const FACEBOOK_CALLBACK_PATH = '/api/auth/facebook/callback';

function getFacebookCallbackUrl(configuredUrl, backendUrl) {
    if (!configuredUrl) {
        return new URL(FACEBOOK_CALLBACK_PATH, backendUrl).toString();
    }

    const callbackUrl = new URL(configuredUrl);
    if (callbackUrl.pathname === '/auth/facebook/callback') {
        callbackUrl.pathname = FACEBOOK_CALLBACK_PATH;
    }
    if (callbackUrl.pathname !== FACEBOOK_CALLBACK_PATH) {
        throw new Error(`FACEBOOK_CALLBACK_URL must use ${FACEBOOK_CALLBACK_PATH}`);
    }

    callbackUrl.search = '';
    callbackUrl.hash = '';
    return callbackUrl.toString();
}

module.exports = { getFacebookCallbackUrl };
