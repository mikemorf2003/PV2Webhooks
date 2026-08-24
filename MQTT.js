
const EMQX_API_URL = 'https://jd217a21.ala.us-east-1.emqxsl.com:8443/api/v5/publish';

const MQTT_TOPIC = 'showPicture';

function send_mqtt_display_event_(image_hash, image_path) {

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
          topic: MQTT_TOPIC,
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