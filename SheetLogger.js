
// this method can be used to send a log entry to specific spreadsheet identified by the SHEET_ID hardcoded below.
// the id of a google spreadsheet can be obtained from the end of the URL on a webpage browsing that same sheet.
function sheetLog(dataToLog) {
    try {
        // 1. REPLACE THIS STRING WITH YOUR ACTUAL SHEET ID
        const SHEET_ID = "1d_GGcKqAoEpd8gIiP6ztOAi1MGeSBoKkDfaoFed4Hwg";

        // 2. Open the spreadsheet using its unique ID
        const ss = SpreadsheetApp.openById(SHEET_ID);

        // 3. Select the target tab (defaults to the first tab, or use ss.getSheetByName("Logs"))
        const sheet = ss.getSheets()[0];

        // 4. Format the data to look clean in the sheet
        const timestamp = new Date();
        let message = dataToLog;

        // If the data is an object or array, convert it to a string so it displays properly
        if (typeof dataToLog === 'object') {
            message = JSON.stringify(dataToLog);
        }

        // 5. Append the timestamp and message as a new row
        sheet.appendRow([timestamp, message]);

    } catch (error) {
        // Fallback if the sheet cannot be opened or written to
        console.error("Failed to write to Google Sheet log: " + error.toString());
    }
}