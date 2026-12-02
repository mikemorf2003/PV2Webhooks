
const EMQX_API_URL = 'https://jd217a21.ala.us-east-1.emqxsl.com:8443/api/v5/publish';

const MQTT_SHOW_PICTURE_TOPIC = 'showPicture';
const MQTT_NOTE_TOPIC = 'note'

function sendMQTTDisplayEvent_(image_hash, image_path) {

    const props = PropertiesService.getScriptProperties();

    const appId = props.getProperty('EMQX_APP_ID');
    const appSecret = props.getProperty('EMQX_APP_SECRET');

    if (!appId || !appSecret) {
        return createErrorResponse('EMQX credentials are not configured.')
    }

    // Create HTTP Basic Authentication
    const credentials = appId + ':' + appSecret;
    const auth = Utilities.base64Encode(credentials);

    payload_string = JSON.stringify({hash: image_hash, path: image_path})

    // Publish to EMQX
    const emqxResponse = UrlFetchApp.fetch(EMQX_API_URL, {
        method: 'post',

        contentType: 'application/json',

        headers: {
          'Authorization': 'Basic ' + auth
        },

        payload: JSON.stringify({
          topic: MQTT_SHOW_PICTURE_TOPIC,
          payload: payload_string,
          qos: 1,
          retain: false
        }),

        muteHttpExceptions: true
    });

    const status = emqxResponse.getResponseCode()
    const body = emqxResponse.getContentText()

    return {
        succeeded: (status === 200) || (status == 202),
        body: body
    }
}

function sendMQTTNoteEvent_(
    noteText,
    authorName,
    noteXPosPercentage,
    noteYPosPercentage,
    noteWidthPercentage,
    noteHeightPercentage,
    pictureHash,
    picturePath,
    clientId,
    noteIdWithinPicture) {

    
    const props = PropertiesService.getScriptProperties();

    const appId = props.getProperty('EMQX_APP_ID');
    const appSecret = props.getProperty('EMQX_APP_SECRET');

    if (!appId || !appSecret) {
        return createErrorResponse('EMQX credentials are not configured.')
    }

    // Create HTTP Basic Authentication
    const credentials = appId + ':' + appSecret;
    const auth = Utilities.base64Encode(credentials);

    if (!noteIdWithinPicture) {
        pictureEntry = fetchFirebaseEntryForHash_(pictureHash);
        if (pictureEntry) {
            if (Object.hasOwn(pictureEntry, "next_note_id_within_picture")) {
                noteIdWithinPicture = pictureEntry["next_note_id_within_picture"]
            }
        }

        if (!noteIdWithinPicture) {
            noteIdWithinPicture = 1
        }

        // we've logically or literally taken the note id from the entry in the record.
        // we need to bump the next note id value to keep the next note from duplicating
        // it.
        saveImageRecordInFirebase_(pictureHash, picturePath, noteIdWithinPicture+1)
    }

    payload_string = JSON.stringify({
        note_text: noteText,
        author_name: authorName,
        note_xpos_percentage: noteXPosPercentage,
        note_ypos_percentage: noteYPosPercentage,
        note_width_percentage: noteWidthPercentage,
        note_height_percentage: noteHeightPercentage,
        picture_hash: pictureHash,
        picture_path: picturePath,
        client_id: clientId,
        note_id_within_picture: noteIdWithinPicture
    });

    // Publish to EMQX
    const emqxResponse = UrlFetchApp.fetch(EMQX_API_URL, {
        method: 'post',

        contentType: 'application/json',

        headers: {
          'Authorization': 'Basic ' + auth
        },

        payload: JSON.stringify({
          topic: MQTT_NOTE_TOPIC,
          payload: payload_string,
          qos: 1,
          retain: false
        }),

        muteHttpExceptions: true
    });

    const status = emqxResponse.getResponseCode()
    const body = emqxResponse.getContentText()

    return {
        succeeded: (status === 200) || (status == 202),
        note_id: noteIdWithinPicture,
        body: body
    }
}