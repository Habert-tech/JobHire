const assert = require('node:assert/strict');
const { test } = require('node:test');
const axios = require('axios');
const nodemailer = require('nodemailer');

const emailSenderPath = require.resolve('../utils/sendEmail');
const settingNames = [
    'BREVO_API_KEY',
    'EMAIL_USER',
    'EMAIL_APP_PASSWORD',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'FROM_EMAIL'
];

function setupEmailSender({ sendMail, post }) {
    const previousSettings = Object.fromEntries(
        settingNames.map((name) => [name, process.env[name]])
    );
    const previousCreateTransport = nodemailer.createTransport;
    const previousPost = axios.post;
    const previousEmailSender = require.cache[emailSenderPath];
    const transportOptions = [];
    const apiRequests = [];

    Object.assign(process.env, {
        BREVO_API_KEY: 'brevo-test-api-key',
        EMAIL_USER: 'mail-user-test-secret@example.test',
        EMAIL_APP_PASSWORD: 'mail-app-password-test-secret',
        SMTP_HOST: 'smtp.legacy.test',
        SMTP_PORT: '25',
        SMTP_USER: 'legacy-user',
        SMTP_PASS: 'legacy-password',
        FROM_EMAIL: 'legacy@example.test'
    });
    nodemailer.createTransport = (options) => {
        transportOptions.push(options);
        return { sendMail };
    };
    axios.post = async (...args) => {
        apiRequests.push(args);
        return post(...args);
    };
    delete require.cache[emailSenderPath];

    return {
        sendEmail: require(emailSenderPath),
        transportOptions,
        apiRequests,
        restore() {
            nodemailer.createTransport = previousCreateTransport;
            axios.post = previousPost;
            delete require.cache[emailSenderPath];
            if (previousEmailSender) {
                require.cache[emailSenderPath] = previousEmailSender;
            }
            for (const [name, value] of Object.entries(previousSettings)) {
                if (value === undefined) delete process.env[name];
                else process.env[name] = value;
            }
        }
    };
}

test('sendEmail uses Brevo HTTP API when BREVO_API_KEY is set', async () => {
    const originalConsoleInfo = console.info;
    const logEntries = [];
    console.info = (message) => logEntries.push(message);
    const setup = setupEmailSender({
        sendMail: async () => {
            assert.fail('Gmail SMTP should not be used when BREVO_API_KEY is set');
        },
        post: async () => ({ data: { messageId: '<message@example.test>' } })
    });

    try {
        const info = await setup.sendEmail({
            to: 'recipient@example.test',
            subject: 'Verification code',
            text: 'Your code is 123456.',
            html: '<p>Your code is 123456.</p>'
        });

        assert.deepEqual(info, { messageId: '<message@example.test>' });
        assert.deepEqual(setup.apiRequests[0], [
            'https://api.brevo.com/v3/smtp/email',
            {
                sender: { email: 'legacy@example.test' },
                to: [{ email: 'recipient@example.test' }],
                subject: 'Verification code',
                textContent: 'Your code is 123456.',
                htmlContent: '<p>Your code is 123456.</p>'
            },
            {
                headers: {
                    'api-key': 'brevo-test-api-key',
                    'content-type': 'application/json',
                    accept: 'application/json'
                }
            }
        ]);
        assert.deepEqual(setup.transportOptions, []);
        assert.deepEqual(logEntries, [
            '[Email] Brevo accepted 1 recipient; messageId=<message@example.test>'
        ]);
        assert.equal(logEntries.join(' ').includes('recipient@example.test'), false);
    } finally {
        setup.restore();
        console.info = originalConsoleInfo;
    }
});

test('sendEmail uses Gmail SMTP fallback when BREVO_API_KEY is missing', async () => {
    const originalConsoleInfo = console.info;
    const logEntries = [];
    const sentMessages = [];
    console.info = (message) => logEntries.push(message);
    const setup = setupEmailSender({
        sendMail: async (message) => {
            sentMessages.push(message);
            return {
                messageId: '<message@example.test>',
                accepted: ['recipient@example.test'],
                rejected: []
            };
        },
        post: async () => {
            assert.fail('Brevo should not be called without BREVO_API_KEY');
        }
    });
    delete process.env.BREVO_API_KEY;

    try {
        const info = await setup.sendEmail({
            to: 'recipient@example.test',
            subject: 'Verification code',
            text: 'Your code is 123456.'
        });

        assert.equal(info.messageId, '<message@example.test>');
        assert.deepEqual(setup.transportOptions[0], {
            service: 'gmail',
            auth: {
                user: 'mail-user-test-secret@example.test',
                pass: 'mail-app-password-test-secret'
            }
        });
        assert.equal(sentMessages[0].from, 'mail-user-test-secret@example.test');
        assert.deepEqual(logEntries, [
            '[Email] BREVO_API_KEY missing; using Gmail SMTP fallback.',
            '[Email] Gmail transport configured user=mail-user-test-secret@example.test',
            '[Email] Gmail accepted 1 recipient(s); messageId=<message@example.test>'
        ]);
        assert.equal(logEntries.join(' ').includes('recipient@example.test'), false);
    } finally {
        setup.restore();
        console.info = originalConsoleInfo;
    }
});

test('sendEmail rejects Gmail SMTP responses that accepted no recipients', async () => {
    const originalConsoleError = console.error;
    const logEntries = [];
    console.error = (message) => logEntries.push(message);
    const setup = setupEmailSender({
        sendMail: async () => ({
            messageId: '<rejected@example.test>',
            accepted: [],
            rejected: ['recipient@example.test']
        }),
        post: async () => {
            assert.fail('Brevo should not be called without BREVO_API_KEY');
        }
    });
    delete process.env.BREVO_API_KEY;

    try {
        await assert.rejects(
            setup.sendEmail({
                to: 'recipient@example.test',
                subject: 'Verification code',
                text: 'Your code is 123456.'
            }),
            /Gmail did not accept all recipients/
        );
        assert.equal(
            logEntries[0],
            '[Email] Failed to send email (EENVELOPE): Gmail did not accept all recipients (accepted: 0, rejected: 1)'
        );
    } finally {
        setup.restore();
        console.error = originalConsoleError;
    }
});

test('sendEmail logs Brevo errors with the API key redacted and does not fall back to SMTP', async () => {
    const originalConsoleError = console.error;
    const logEntries = [];
    console.error = (message) => logEntries.push(message);
    const brevoError = Object.assign(
        new Error('Brevo rejected request using brevo-test-api-key'),
        { code: 'ERR_BAD_REQUEST' }
    );
    const setup = setupEmailSender({
        sendMail: async () => {
            assert.fail('SMTP should not be used when a configured Brevo request fails');
        },
        post: async () => {
            throw brevoError;
        }
    });

    try {
        await assert.rejects(
            setup.sendEmail({
                to: 'recipient@example.test',
                subject: 'Verification code',
                text: 'Your code is 123456.'
            }),
            (error) => error === brevoError
        );
        assert.equal(
            logEntries[0],
            '[Email] Failed to send email (ERR_BAD_REQUEST): Brevo rejected request using [redacted]'
        );
        assert.deepEqual(setup.transportOptions, []);
    } finally {
        setup.restore();
        console.error = originalConsoleError;
    }
});
