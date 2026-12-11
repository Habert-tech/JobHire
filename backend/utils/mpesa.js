const axios = require('axios');

const OAUTH_URL = 'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials';
const STK_PUSH_URL = 'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest';

function getDarajaConfig() {
    const config = {
        consumerKey: process.env.MPESA_CONSUMER_KEY,
        consumerSecret: process.env.MPESA_CONSUMER_SECRET,
        shortcode: process.env.MPESA_SHORTCODE,
        passkey: process.env.MPESA_PASSKEY,
        callbackUrl: process.env.MPESA_CALLBACK_URL
    };
    const missing = Object.entries(config)
        .filter(([, value]) => typeof value !== 'string' || !value.trim())
        .map(([name]) => name);

    if (missing.length) {
        throw new Error(`M-Pesa is not configured: missing ${missing.join(', ')}`);
    }
    return config;
}

function normalizePhoneNumber(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const digits = value.trim().replace(/[\s()+-]/g, '');
    if (/^0[17]\d{8}$/.test(digits)) {
        return `254${digits.slice(1)}`;
    }
    if (/^(?:254)?[17]\d{8}$/.test(digits)) {
        return digits.startsWith('254') ? digits : `254${digits}`;
    }
    return null;
}

function getDarajaTimestamp(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Nairobi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(now);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

async function getAccessToken(config = getDarajaConfig()) {
    try {
        const response = await axios.get(OAUTH_URL, {
            auth: {
                username: config.consumerKey,
                password: config.consumerSecret
            }
        });
        if (typeof response.data?.access_token !== 'string' || !response.data.access_token) {
            throw new Error('Daraja OAuth response did not include an access token');
        }
        return response.data.access_token;
    } catch (error) {
        const providerMessage = error.response?.data?.errorMessage
            || error.response?.data?.error
            || error.message;
        throw new Error(`Unable to obtain M-Pesa access token: ${providerMessage}`);
    }
}

async function initiateStkPush({ phoneNumber, amount, description }) {
    const config = getDarajaConfig();
    const accessToken = await getAccessToken(config);
    const timestamp = getDarajaTimestamp();
    const password = Buffer.from(
        `${config.shortcode}${config.passkey}${timestamp}`
    ).toString('base64');

    try {
        const response = await axios.post(STK_PUSH_URL, {
            BusinessShortCode: config.shortcode,
            Password: password,
            Timestamp: timestamp,
            TransactionType: 'CustomerPayBillOnline',
            Amount: amount,
            PartyA: phoneNumber,
            PartyB: config.shortcode,
            PhoneNumber: phoneNumber,
            CallBackURL: config.callbackUrl,
            AccountReference: 'JobHire',
            TransactionDesc: description
        }, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        if (!response.data?.CheckoutRequestID || !response.data?.MerchantRequestID) {
            throw new Error('Daraja STK response did not include request identifiers');
        }
        return response.data;
    } catch (error) {
        const providerMessage = error.response?.data?.errorMessage
            || error.response?.data?.ResponseDescription
            || error.message;
        throw new Error(`Unable to initiate M-Pesa STK Push: ${providerMessage}`);
    }
}

module.exports = {
    getAccessToken,
    getDarajaTimestamp,
    initiateStkPush,
    normalizePhoneNumber
};
