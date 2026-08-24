// for accessing firebase database that maintains hash codes for images in the google drive
const FIREBASE_DB_URL = "https://pictureviewer2hashdb-default-rtdb.firebaseio.com/"; // Include trailing slash
const FIREBASE_SECRET = "PYdpo04ciKyFMzMJCR4TOhpCoLNoEU0cztvh7clp";

function fetchFirebaseEntryForHash_(hash) {
    // We check if a record exists at the specific hash path
    const url = FIREBASE_DB_URL + "images/" + hash + ".json?auth=" + FIREBASE_SECRET;

    const response = UrlFetchApp.fetch(url, {
        "method": "get",
        "muteHttpExceptions": true
    });

    const data = JSON.parse(response.getContentText());

    return data
}

function isHashPresentInFirebase_(hash) {
    return fetchFirebaseEntryForHash_(hash) !== null;
}

/**
 * Saves a new image record to Firebase.
 * @param {string} hash - The binary hash.
 * @param {string} filePath - The Google Drive path and filename.
 */
function saveImageRecordInFirebase_(hash, filePath) {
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

