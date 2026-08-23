// testing again

function doPost(e) {
  try {
    // Parse the incoming JSON payload
    var payload = JSON.parse(e.postData.contents);

    if (payload.action === "upload") {
      return handleUpload(payload)
    } else if (payload.action == "display") {
      return handleDisplayRequest(payload)
    } else {
      return createErrorResponse("Missing parameter: action is required.")
    }
  } catch (error) {
    return createErrorResponse(error)
  }
}

function createErrorResponse(error) {
  return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
}

const EMQX_API_URL =
  'https://jd217a21.ala.us-east-1.emqxsl.com:8443/api/v5/publish';

const MQTT_TOPIC = 'showPicture';

function handleDisplayRequest(payload) {

  if (!payload.imageSha256Hash) {
    return createErrorResponse('no hash value supplied')
  }

  firebaseEntry = fetchFirebaseEntryForHash(payload.imageSha256Hash)
  if (!firebaseEntry) {
    return createErrorResponse('image must be uploaded first')
  }

  // Get credentials from Script Properties
  const props = PropertiesService.getScriptProperties();

  const appId = props.getProperty('EMQX_APP_ID');
  const appSecret = props.getProperty('EMQX_APP_SECRET');

  if (!appId || !appSecret) {
    return createErrorResponse('EMQX credentials are not configured.')
  }

  // Create HTTP Basic Authentication
  const credentials = appId + ':' + appSecret;
  const auth = Utilities.base64Encode(credentials);

  payload_string = JSON.stringify({hash: payload.imageSha256Hash, path: firebaseEntry.path})

  // Publish to EMQX
  const emqxResponse = UrlFetchApp.fetch(EMQX_API_URL, {
    method: 'post',

    contentType: 'application/json',

    headers: {
      'Authorization': 'Basic ' + auth
    },

    payload: JSON.stringify({
      topic: MQTT_TOPIC,
      payload: payload_string,
      qos: 1,
      retain: false
    }),

    muteHttpExceptions: true
  });

  const status = emqxResponse.getResponseCode();
  const body = emqxResponse.getContentText();

  // Return EMQX's response to the iPhone
  return ContentService
    .createTextOutput(JSON.stringify({
      success: status === 200 || status === 202,
      emqxStatus: status,
      emqxResponse: body
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function handleUpload(payload) {
  // Validate essential parameters
  if (!payload.image || !payload.filename || !payload.type) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: "Missing parameters: image, filename, and type are required."
    })).setMimeType(ContentService.MimeType.JSON);
  }

  // start with the digital pictures folder. the id is from the url at the top
  // of the page when the "Digital Pictures" folder is displayed in google drive
  // via the web page.
  var digitalPicturesFolderId = "1XmU-MEiZ9FhvyBl5yt6V22XHZHpU5nvz"; 
  var digitalPicturesFolder = DriveApp.getFolderById(digitalPicturesFolderId);

  // determine the year and month the picture was taken (ideally) or today's
  // year and month if not provided in the json payload
  var yearAndMonth = getYearAndMonth(payload)

  // find or create a folder to contain the image based on the year and month
  var folder = findOrCreateFolderForYearAndMonth(
    digitalPicturesFolder, yearAndMonth)

  if (!folder) {
    return createErrorResponse("Failed to create or find parentFolder")
  }
  
  // Decode the Base64 data into raw binary bytes
  var decodedData = Utilities.base64Decode(payload.image);
  
  // Construct a Google Blob object from the raw data
  var blob = Utilities.newBlob(decodedData, payload.type, payload.filename);

  const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, blob.getBytes());
  var stringHash = convertBinaryToHexString(rawHash)

  // check if stringHash in firebase db already, if so - return duplicate error
  var relativeFilePath = getRelativeFolderPath(folder, digitalPicturesFolder) + '/' + payload.filename;
  if (!isImageUnique(relativeFilePath, stringHash)) {
    return createErrorResponse("Duplicate Image")
  }
  
  // Commit the file to Google Drive
  var file = folder.createFile(blob);
  
  // Return an explicit HTTP 200 success response payload
  return ContentService.createTextOutput(JSON.stringify({
    status: "success",
    fileId: file.getId(),
    fileName: file.getName()
  })).setMimeType(ContentService.MimeType.JSON);
}

function getRelativeFolderPath(startFolder, rootFolder) {
  try {
    let path = startFolder.getName();

    // sanity check
    if (startFolder.getId() == rootFolder.getId()) {
      return "/"
    }

    let parents = startFolder.getParents();

    // Loop through parent folders to build the path
    while (parents.hasNext()) {
      const folder = parents.next();

      // stop if this parent matches the supplied root. we have to check this by id
      // as an "==" comparison can fail even if the folders represented are the same
      if (folder.getId() == rootFolder.getId()) {
        break;
      }

      path = folder.getName() + '/' + path;
      parents = folder.getParents(); // Move up to the next parent level
    }

    Logger.log('Folder Path: ' + path);
    return path;
  } catch (error) {
    Logger.log('Error: ' + error.toString());
    return null;
  }
}

function convertBinaryToHexString(binaryArray) {
  let hashStr = "";
  for (let i = 0; i < binaryArray.length; i++) {
    let byteVal = binaryArray[i];
    
    // Convert signed byte (-128 to 127) to unsigned (0 to 255)
    if (byteVal < 0) {
      byteVal += 256;
    }
    
    // Convert to a base-16 (hex) string
    let byteHex = byteVal.toString(16);
    
    // Ensure two digits (e.g., "0a" instead of "a")
    if (byteHex.length == 1) {
      byteHex = "0" + byteHex;
    }
    
    hashStr += byteHex;
  }
  
  return hashStr;
}

  /**
    returns the full year as a string - e.g. "2026" - under the key year
    returns the month name as a string - e.g. "July" - under the key month

    assumes that the payload either has year and month fields already set
    and conforming to the above format or does not have them at all, in which
    case the year and month are determined by the current date 
  */
function getYearAndMonth(payload) {

  // use the year and month from the metadata of the post request, if present
  if (payload.year && payload.month) {
    return { year: payload.year, month: payload.month }
  }

  // year or date not set in post request, use the current year and month

  const today = new Date();

  const monthName = today.toLocaleString('default', { month: 'long'});

  return {year: today.getFullYear(), month: monthName}
}

/**
    returns a folder appropriate for storing the image based on the yearAndMonth supplied.
    return null if no folder can be found or created (error condition).

    details: finds a year folder under the given root 'digitalPicturesFoler', if present, 
    and creates one if not present. under the year folder, looks for a month folder and
    returns it as the parent folder if present. if not, creates a folder of the same name
    as the month and returns that.
*/
function findOrCreateFolderForYearAndMonth(digitalPicturesFolder, yearAndMonth) {

  var yearFolder;
  const digitalPictureFolderIterator = digitalPicturesFolder.getFoldersByName(yearAndMonth.year);
  if (digitalPictureFolderIterator && digitalPictureFolderIterator.hasNext()) {
    yearFolder = digitalPictureFolderIterator.next()
  } else {
    yearFolder = digitalPicturesFolder.createFolder(yearAndMonth.year)
  }
  if (!yearFolder) {
    return null
  }

  var monthFolder;
  const monthFolderIterator = yearFolder.getFoldersByName(yearAndMonth.month)
  if (monthFolderIterator && monthFolderIterator.hasNext()) {
    monthFolder = monthFolderIterator.next()
  } else {
    monthFolder = yearFolder.createFolder(yearAndMonth.month)
  }
  if (!monthFolder) {
    return null
  }

  return monthFolder
}

// Configuration
const FIREBASE_DB_URL = "https://pictureviewer2hashdb-default-rtdb.firebaseio.com/"; // Include trailing slash
const FIREBASE_SECRET = "PYdpo04ciKyFMzMJCR4TOhpCoLNoEU0cztvh7clp";

function isDuplicate(hash) {
  return fetchFirebaseEntryForHash(hash) !== null;
}

function fetchFirebaseEntryForHash(hash) {
  // We check if a record exists at the specific hash path
  const url = FIREBASE_DB_URL + "images/" + hash + ".json?auth=" + FIREBASE_SECRET;
  
  const response = UrlFetchApp.fetch(url, {
    "method": "get",
    "muteHttpExceptions": true
  });
  
  const data = JSON.parse(response.getContentText());

  return data
}

/**
 * Saves a new image record to Firebase.
 * @param {string} hash - The binary hash.
 * @param {string} filePath - The Google Drive path and filename.
 */
function saveImageRecord(hash, filePath) {
  const url = FIREBASE_DB_URL + "images/" + hash + ".json?auth=" + FIREBASE_SECRET;
  
  const payload = {
    "path": filePath,
    "timestamp": new Date().toISOString()
  };
  
  const options = {
    "method": "put", // PUT overwrites or creates data at this exact node
    "contentType": "application/json",
    "payload": JSON.stringify(payload),
    "muteHttpExceptions": true
  };
  
  UrlFetchApp.fetch(url, options);
}

function isImageUnique(filePath, fileHash) {
  if (isDuplicate(fileHash)) {
    Logger.log("Duplicate found! Prohibiting upload/storage for: " + filePath);
    return false;
  }
  
  Logger.log("New unique image found. Saving record...");
  saveImageRecord(fileHash, filePath);
  return true;
}

