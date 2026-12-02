const NONCE_TTL_SECONDS = 10 * 60;
const MAX_CLOCK_SKEW_SECONDS = 30

function authenticateUploadRequest_(e) {

    // ----------------------------------------------------------
    // Get form fields expected for upload request
    // ----------------------------------------------------------

    const timestampText = getParameter_(e, 'timestamp');

    const nonce = getParameter_(e, 'nonce');

    const filename = getParameter_(e, 'filename');

    const image = getParameter_(e, 'image');

    const suppliedSignature = getParameter_(e, 'signature');

    // note: the following fields are not used in the signature calculation, but are part of the payload being
    // processed

    const type = getParameter_(e, 'type')

    if (!timestampText ||
        !nonce ||
        !filename ||
        !image ||
        !suppliedSignature ||
        !type) {

        throw new SecurityError_('Missing parameter');
    }


    // ----------------------------------------------------------
    // Validate timestamp
    // ----------------------------------------------------------

    validateTimestamp_(timestampText)

    // ----------------------------------------------------------
    // Validate nonce
    // ----------------------------------------------------------

    validateNonce_(nonce)

    // ----------------------------------------------------------
    // Construct EXACT signing string
    //
    // This must match the Shortcut exactly.
    // ----------------------------------------------------------

    const signingString =
            timestampText + '|' +
            nonce + '|' +
            filename + '|' +
            image;

    // ----------------------------------------------------------
    // Validate the signature
    // ----------------------------------------------------------

    validateSignature_(signingString, suppliedSignature)

    // ----------------------------------------------------------
    // Only consume the nonce AFTER authentication succeeds.
    // ----------------------------------------------------------
    const cache = CacheService.getScriptCache();
    const nonceKey = 'upload_nonce_' + nonce;
    cache.put(nonceKey, '1', NONCE_TTL_SECONDS);

    // return an object containing fields required to process the image
    return {
        timestamp: timestampText,
        filename: filename,
        image: image,
        type: type
    };
}

function authenticateDisplayRequest_(e) {

    // ----------------------------------------------------------
    // Get form fields expected for display request
    // ----------------------------------------------------------

    const timestampText = getParameter_(e, 'timestamp');

    const nonce = getParameter_(e, 'nonce');

    const hash = getParameter_(e, 'hash');

    const suppliedSignature = getParameter_(e, 'signature');

    if (!timestampText ||
        !nonce ||
        !hash ||
        !suppliedSignature) {

        throw new SecurityError_('Missing parameter');
    }

    // ----------------------------------------------------------
    // Validate timestamp
    // ----------------------------------------------------------

    validateTimestamp_(timestampText)

    // ----------------------------------------------------------
    // Validate nonce
    // ----------------------------------------------------------

    validateNonce_(nonce)

    // ----------------------------------------------------------
    // Construct EXACT signing string
    //
    // This must match the Shortcut exactly.
    // ----------------------------------------------------------

    const signingString =
            timestampText + '|' +
            nonce + '|' +
            hash;

    // ----------------------------------------------------------
    // Validate the signature
    // ----------------------------------------------------------

    validateSignature_(signingString, suppliedSignature)

    // ----------------------------------------------------------
    // Only consume the nonce AFTER authentication succeeds.
    // ----------------------------------------------------------
    const cache = CacheService.getScriptCache();
    const nonceKey = 'display_nonce_' + nonce;
    cache.put(nonceKey, '1', NONCE_TTL_SECONDS);

    // file path is only provided if the sender is picture viewer app
    // running on pc. in this case, the image being displayed will
    // already be present in the source drive and the path will be 
    // provided. (for smartphones requesting a display request only
    // the images hash is provided, which may or may not be present
    // already on the source drive.)
    const optional_path = getParameter_(e, 'file_path')

    // return an object containing fields required to process the image
    return {
        timestamp: timestampText,
        imageHash: hash,
        filePath: optional_path
    };
}

function authenticateNoteRequest_(e) {

    // ----------------------------------------------------------
    // Get form fields expected for upload request
    // ----------------------------------------------------------

    const timestamp = getParameter_(e, 'timestamp');

    const nonce = getParameter_(e, 'nonce');

    const clientId = getParameter_(e, 'client_id');

    const noteText = getParameter_(e, 'note_text');
    const authorName = getParameter_(e, 'author_name');

    const noteXPosPercentage = getParameter_(e, 'x_pos_perc');
    const noteYPosPercentage = getParameter_(e, 'y_pos_perc');
    const noteWidthPercentage = getParameter_(e, 'width_perc');
    const noteHeightPercentage = getParameter_(e, 'height_perc');

    const pictureHash = getParameter_(e, 'picture_hash');
    const picturePath = getParameter_(e, 'picture_path')

    const suppliedSignature = getParameter_(e, 'signature');

    if (!timestamp ||
        !nonce ||
        !clientId ||
        !noteText ||
        !authorName ||
        !noteXPosPercentage ||
        !noteYPosPercentage ||
        !noteWidthPercentage ||
        !noteHeightPercentage ||
        !pictureHash ||
        !picturePath ||
        !suppliedSignature) {

        throw new SecurityError_('Missing parameter');
    }


    // ----------------------------------------------------------
    // Validate timestamp
    // ----------------------------------------------------------

    validateTimestamp_(timestamp);

    // ----------------------------------------------------------
    // Validate nonce
    // ----------------------------------------------------------

    validateNonce_(nonce);

    // ----------------------------------------------------------
    // Construct EXACT signing string
    //
    // This must match the Shortcut exactly.
    // ----------------------------------------------------------

    const signingString =
            timestamp + '|' +
            nonce + '|' +
            clientId + '|' +
            noteText + '|' +
            pictureHash + '|' +
            picturePath + '|' +
            authorName + '|' +
            noteXPosPercentage + '|' +
            noteYPosPercentage + '|' +
            noteWidthPercentage + '|' +
            noteHeightPercentage;

    // ----------------------------------------------------------
    // Validate the signature
    // ----------------------------------------------------------

    validateSignature_(signingString, suppliedSignature)

    // ----------------------------------------------------------
    // Only consume the nonce AFTER authentication succeeds.
    // ----------------------------------------------------------
    const cache = CacheService.getScriptCache();
    const nonceKey = 'upload_nonce_' + nonce;
    cache.put(nonceKey, '1', NONCE_TTL_SECONDS);

    // this optional parameter is not used in the signature calculation
    // but may be present in the transmission
    const noteIdWithinPicture = getParameter_(e, 'note_id_within_picture')

    // return an object containing fields required to process the image
    return {
        timestamp: timestamp,
        clientId: clientId,
        noteText: noteText,
        noteXPosPercentage: noteXPosPercentage,
        noteYPosPercentage: noteYPosPercentage,
        noteWidthPercentage: noteWidthPercentage,
        noteHeightPercentage: noteHeightPercentage,
        pictureHash: pictureHash,
        picturePath: picturePath,
        authorName: authorName,
        noteIdWithinPicture: noteIdWithinPicture
    };
}

function validateTimestamp_(timestampText) {

    if (!/^\d+$/.test(timestampText)) {
        throw new SecurityError_('Invalid timestamp');
    }

    const timestamp = Number(timestampText);

    if (!Number.isSafeInteger(timestamp)) {
        throw new SecurityError_('Invalid timestamp');
    }

    const now = Math.floor(Date.now() / 1000);

    if (Math.abs(now - timestamp) > MAX_CLOCK_SKEW_SECONDS) {
        throw new SecurityError_('Expired request');
    }
}

function validateNonce_(nonce) {

    if (!/^[0-9a-fA-F-]{36}$/.test(nonce)) {
        throw new SecurityError_('Invalid nonce');
    }

    const cache = CacheService.getScriptCache();

    const nonceKey = 'upload_nonce_' + nonce;

    if (cache.get(nonceKey) !== null) {
        throw new SecurityError_('Nonce already used');
    }
}

function getHmacSecret_() {

    const props = PropertiesService.getScriptProperties();

    secret = props.getProperty('SHORTCUT_HMAC_SECRET');

    if (!secret) {
        throw new Error('SHORTCUT_HMAC_SECRET not configured');
    }

    return secret
}

function validateSignature_(signingString, suppliedSignature) {

    // ----------------------------------------------------------
    // Calculate expected HMAC from the signing string
    // ----------------------------------------------------------

    secret = getHmacSecret_()

    const expectedSignatureBytes =
        Utilities.computeHmacSha256Signature(
            signingString,
            secret,
            Utilities.Charset.UTF_8
        );

    const expectedSignature = convertBinaryToHexString_(expectedSignatureBytes);

    // ----------------------------------------------------------
    // Compare signatures
    // ----------------------------------------------------------

    if (!constantTimeEquals_(expectedSignature, suppliedSignature)) {
        throw new SecurityError_('Invalid signature');
    }
}


// ============================================================
// Constant-time comparison
// ============================================================

function constantTimeEquals_(a, b) {

    if (typeof a !== 'string' || typeof b !== 'string') {
        return false;
    }

    if (a.length !== b.length) {
        return false;
    }

    let result = 0;

    for (let i = 0; i < a.length; i++) {
        result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
}

// ============================================================
// Security error
// ============================================================

function SecurityError_(message) {

    this.name = 'SecurityError';
    this.message = message;

    if (Error.captureStackTrace) {
        Error.captureStackTrace(this, SecurityError_);
    }
}

SecurityError_.prototype = Object.create(Error.prototype);

SecurityError_.prototype.constructor = SecurityError_;
