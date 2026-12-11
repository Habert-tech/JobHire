const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');

const emailSenderPath = require.resolve('../utils/sendEmail');
const settingNames = [
    'EMAIL_USER',
    'EMAIL_APP_PASSWORD',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'FROM_EMAIL'
];

function setupEmailSender(sendMail) {
    const previousSettings = Object.fromEntries(
        settingNames.map((name) => [name, process.env[name]])
    );
    const previousCreateTransport = nodemailer.createTransport;
    const previousEmailSender = require.cache[emailSenderPath];
    const transportOptions = [];

    Object.assign(process.env, {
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
    delete require.cache[emailSenderPath];

    return {
        sendEmail: require(emailSenderPath),
        transportOptions,
        restore() {
            nodemailer.createTransport = previousCreateTransport;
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

test('sendEmail uses Gmail credentials and logs accepted delivery without recipient details', async () => {
    const originalConsoleInfo = console.info;
    const logEntries = [];
    const sentMessages = [];
    console.info = (message) => logEntries.push(message);
    const setup = setupEmailSender(async (message) => {
        sentMessages.push(message);
        return {
        messageId: '<message@example.test>',
        accepted: ['recipient@example.test'],
        rejected: []
        };
    });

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
            '[Email] Gmail transport configured user=mail-user-test-secret@example.test',
            '[Email] Gmail accepted 1 recipient(s); messageId=<message@example.test>'
        ]);
        assert.equal(logEntries.join(' ').includes('recipient@example.test'), false);
    } finally {
        setup.restore();
        console.info = originalConsoleInfo;
    }
});

test('sendEmail rejects SMTP responses that accepted no recipients', async () => {
    const originalConsoleError = console.error;
    const logEntries = [];
    console.error = (message) => logEntries.push(message);
    const setup = setupEmailSender(async () => ({
        messageId: '<rejected@example.test>',
        accepted: [],
        rejected: ['recipient@example.test']
    }));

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

test('sendEmail logs SMTP errors with credentials redacted and rethrows them', async () => {
    const originalConsoleError = console.error;
    const logEntries = [];
    console.error = (message) => logEntries.push(message);
    const smtpError = Object.assign(
        new Error('Invalid login: mail-user-test-secret@example.test mail-app-password-test-secret'),
        { code: 'EAUTH' }
    );
    const setup = setupEmailSender(async () => {
        throw smtpError;
    });

    try {
        await assert.rejects(
            setup.sendEmail({
                to: 'recipient@example.test',
                subject: 'Verification code',
                text: 'Your code is 123456.'
            }),
            (error) => error === smtpError
        );
        assert.equal(
            logEntries[0],
            '[Email] Failed to send email (EAUTH): Invalid login: [redacted] [redacted]'
        );
    } finally {
        setup.restore();
        console.error = originalConsoleError;
    }
});
