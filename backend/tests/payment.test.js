const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const Payment = require('../models/Payment');
const { getDarajaTimestamp, initiateStkPush, normalizePhoneNumber } = require('../utils/mpesa');

test('normalizes Kenyan mobile numbers and rejects unsupported formats', () => {
    assert.equal(normalizePhoneNumber('0712 345 678'), '254712345678');
    assert.equal(normalizePhoneNumber('+254 112 345 678'), '254112345678');
    assert.equal(normalizePhoneNumber('254712345678'), '254712345678');
    assert.equal(normalizePhoneNumber('071234567'), null);
    assert.equal(normalizePhoneNumber('254212345678'), null);
    assert.equal(normalizePhoneNumber(712345678), null);
});

test('formats Daraja timestamps using the Nairobi timezone', () => {
    assert.equal(getDarajaTimestamp(new Date('2026-01-01T00:00:00.000Z')), '20260101030000');
});

test('payment schema only allows pending, completed, or failed upgrade payments', async () => {
    const payment = new Payment({
        employerId: '507f1f77bcf86cd799439011',
        upgradeType: 'featured_job',
        phoneNumber: '254712345678',
        amount: 500,
        merchantRequestID: 'merchant-request',
        checkoutRequestID: 'checkout-request'
    });
    await payment.validate();

    payment.status = 'refunded';
    await assert.rejects(payment.validate(), /status/);
});

test('initiates the sandbox STK request with the Daraja password and required transaction fields', async () => {
    const originalGet = axios.get;
    const originalPost = axios.post;
    const originalEnv = {};
    const config = {
        MPESA_CONSUMER_KEY: 'test-key',
        MPESA_CONSUMER_SECRET: 'test-secret',
        MPESA_SHORTCODE: '174379',
        MPESA_PASSKEY: 'test-passkey',
        MPESA_CALLBACK_URL: 'https://example.test/api/payments/callback'
    };
    for (const [key, value] of Object.entries(config)) {
        originalEnv[key] = process.env[key];
        process.env[key] = value;
    }

    let captured;
    let capturedOAuth;
    axios.get = async (url, options) => {
        capturedOAuth = { url, options };
        return { data: { access_token: 'test-token' } };
    };
    axios.post = async (url, body, options) => {
        captured = { url, body, options };
        return {
            data: {
                MerchantRequestID: 'merchant-request',
                CheckoutRequestID: 'checkout-request'
            }
        };
    };

    try {
        await initiateStkPush({
            phoneNumber: '254712345678',
            amount: 500,
            description: 'Featured job upgrade'
        });
        assert.equal(
            capturedOAuth.url,
            'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials'
        );
        assert.deepEqual(capturedOAuth.options.auth, {
            username: config.MPESA_CONSUMER_KEY,
            password: config.MPESA_CONSUMER_SECRET
        });
        assert.match(captured.url, /mpesa\/stkpush\/v1\/processrequest$/);
        assert.equal(captured.body.TransactionType, 'CustomerPayBillOnline');
        assert.equal(captured.body.Amount, 500);
        assert.equal(captured.body.PartyA, '254712345678');
        assert.equal(captured.body.PhoneNumber, '254712345678');
        assert.equal(captured.options.headers.Authorization, 'Bearer test-token');
        assert.equal(
            Buffer.from(captured.body.Password, 'base64').toString(),
            `${config.MPESA_SHORTCODE}${config.MPESA_PASSKEY}${captured.body.Timestamp}`
        );
    } finally {
        axios.get = originalGet;
        axios.post = originalPost;
        for (const key of Object.keys(config)) {
            if (originalEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = originalEnv[key];
            }
        }
    }
});
