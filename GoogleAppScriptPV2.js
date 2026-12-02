 // max file size that can be uploaded - 10M
const MAX_BASE64_BYTES = 10 * 1024 * 1024;

function doPost(e) {
    try {
        action = getParameter_(e, 'action')

        if (action === "upload") {
            payload = authenticateUploadRequest_(e);
            return handleUploadRequest_(payload)
        } else if (action === "display") {
            payload = authenticateDisplayRequest_(e);
            return handleDisplayRequest_(payload)
        } else if (action === "note") {
            payload = authenticateNoteRequest_(e)
            return handleNoteRequest_(payload)
        } else {
            return createErrorResponse_("Unrecognized action")
        }
    } catch (error) {
        return createErrorResponse_(error)
    }
}

// ============================================================
// Get a single form parameter
// ============================================================

function getParameter_(e, name) {

    if (!e || !e.parameter) {
        return null;
    }

    return e.parameter[name] || null;
}

function createErrorResponse_(error) {
    return ContentService.createTextOutput(JSON.stringify({
        success: false,
        status: "error",
        message: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
}

function handleDisplayRequest_(payload) {

    if (!payload.imageHash) {
        return createErrorResponse_('no hash value supplied')
    }

    filePath = payload.filePath
    if (filePath === null) {
        firebaseEntry = fetchFirebaseEntryForHash_(payload.imageHash)
        if (!firebaseEntry) {
            return createErrorResponse_('image must be uploaded first')
        }
        filePath = firebaseEntry.path
    }

    mqttResult = sendMQTTDisplayEvent_(payload.imageHash, filePath)

    return ContentService.createTextOutput(JSON.stringify({
        success: mqttResult.succeeded,
        response: mqttResult.body
    })).setMimeType(ContentService.MimeType.JSON);
}

function handleNoteRequest_(payload) {

    mqttResult = sendMQTTNoteEvent_(
        payload.noteText,
        payload.authorName,
        payload.noteXPosPercentage,
        payload.noteYPosPercentage,
        payload.noteWidthPercentage,
        payload.noteHeightPercentage,
        payload.pictureHash,
        payload.picturePath,
        payload.clientId,
        payload.noteIdWithinPicture
    );

    if (mqttResult.succeeded) {
        data_obj = {'note_id': mqttResult.note_id};
        response_body = JSON.stringify(data_obj);
    } else {
        response_body = mqttResult.body
    }

    return ContentService.createTextOutput(JSON.stringify({
        success: mqttResult.succeeded,
        response: response_body
    })).setMimeType(ContentService.MimeType.JSON);
}

function handleUploadRequest_(payload) {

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
    var yearAndMonth = getYearAndMonth_(payload)

    // find or create a folder to contain the image based on the year and month
    var folder = findOrCreateFolderForYearAndMonth_(digitalPicturesFolder, yearAndMonth)

    if (!folder) {
        return createErrorResponse_("Failed to create or find parentFolder")
    }

    // Decode the Base64 data into raw binary bytes
    var decodedData = Utilities.base64Decode(payload.image);

    // sanity check decoded data size
    if (decodedData.length === 0) {
        return createErrorResponse_("No image data")
    }

    if (decodedData.length > MAX_BASE64_BYTES) {
        return createErrorResponse_("Image too large")
    }

    // Construct a Google Blob object from the raw data
    var blob = Utilities.newBlob(decodedData, payload.type, payload.filename);

    const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, blob.getBytes());
    var stringHash = convertBinaryToHexString_(rawHash)

    // check if stringHash in firebase db already, if so - return duplicate error
    var relativeFilePath = getRelativeFolderPath_(folder, digitalPicturesFolder) + '/' + payload.filename;

    if (isHashPresentInFirebase_(stringHash)) {
        return createErrorResponse_("Duplicate Image")
    }

    saveImageRecordInFirebase_(stringHash, relativeFilePath)

    // Commit the file to Google Drive
    var file = folder.createFile(blob);

    // Return an explicit HTTP 200 success response payload
    return ContentService.createTextOutput(JSON.stringify({
        success: true,
        status: "success",
        fileId: file.getId(),
        fileName: file.getName()
    })).setMimeType(ContentService.MimeType.JSON);
}

function getRelativeFolderPath_(startFolder, rootFolder) {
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

        sheetLog('Folder Path: ' + path);

        return path;
    } catch (error) {

        sheetLog('Error: ' + error.toString());
        return null;
    }
}

function convertBinaryToHexString_(binaryArray) {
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
function getYearAndMonth_(payload) {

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
function findOrCreateFolderForYearAndMonth_(digitalPicturesFolder, yearAndMonth) {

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
