const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const bcrypt = require('bcryptjs');
const express = require('express');
const nodemailer = require('nodemailer');
const Staff = require('../models/Staff');
const authRoutes = require('../routes/authRoutes');

const originalCreateTransport = nodemailer.createTransport;
const originalEmailUser = process.env.EMAIL_USER;
const originalEmailAppPassword = process.env.EMAIL_APP_PASSWORD;
let sendMailImplementation = async () => {
    throw new Error('Email sending was not expected in this test');
};

process.env.EMAIL_USER = 'reset-test@example.test';
process.env.EMAIL_APP_PASSWORD = 'reset-test-app-password';
nodemailer.createTransport = () => ({
    sendMail: (message) => sendMailImplementation(message)
});

after(() => {
    nodemailer.createTransport = originalCreateTransport;
    if (originalEmailUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = originalEmailUser;
    if (originalEmailAppPassword === undefined) delete process.env.EMAIL_APP_PASSWORD;
    else process.env.EMAIL_APP_PASSWORD = originalEmailAppPassword;
});

async function withServer(run) {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    const server = await new Promise((resolve) => {
        const listeningServer = app.listen(0, () => resolve(listeningServer));
    });

    try {
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        server.closeAllConnections();
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

async function postJson(baseUrl, path, body) {
    const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    return { response, body: await response.json() };
}

function findOneWithResetFields(user, email) {
    return (filter) => {
        assert.deepEqual(filter, { email });
        return {
            select(projection) {
                assert.equal(projection, '+resetPasswordOtp +resetPasswordOtpExpires');
                return Promise.resolve(user);
            }
        };
    };
}

test('Staff schema stores hashed reset codes and their expiry', () => {
    assert.equal(Staff.schema.path('resetPasswordOtp').instance, 'String');
    assert.equal(Staff.schema.path('resetPasswordOtpExpires').instance, 'Date');
    assert.equal(Staff.schema.path('resetPasswordOtp').options.select, false);
    assert.equal(Staff.schema.path('resetPasswordOtpExpires').options.select, false);
});

test('POST /api/auth/forgot-password sends a 10-minute code and returns a generic response', async () => {
    const originalFindOne = Staff.findOne;
    const email = 'user@example.test';
    const user = {
        email,
        resetPasswordOtp: null,
        resetPasswordOtpExpires: null,
        async save() {}
    };
    let sentMessage;
    let sentAt;
    Staff.findOne = async (filter) => {
        assert.deepEqual(filter, { email });
        return user;
    };
    sendMailImplementation = async (message) => {
        sentMessage = message;
        sentAt = Date.now();
        return { accepted: [message.to], rejected: [], messageId: '<reset@example.test>' };
    };

    try {
        await withServer(async (baseUrl) => {
            const { response, body } = await postJson(baseUrl, '/api/auth/forgot-password', { email });
            assert.equal(response.status, 200);
            assert.deepEqual(body, {
                message: 'If an account with that email exists, a password reset code has been sent.'
            });
        });

        const otp = sentMessage.text.match(/\b(\d{6})\b/)[1];
        assert.equal(sentMessage.to, email);
        assert.equal(await bcrypt.compare(otp, user.resetPasswordOtp), true);
        assert.notEqual(user.resetPasswordOtp, otp);
        assert.ok(user.resetPasswordOtpExpires.getTime() >= sentAt + 9 * 60 * 1000);
        assert.ok(user.resetPasswordOtpExpires.getTime() <= sentAt + 10 * 60 * 1000 + 1000);
    } finally {
        Staff.findOne = originalFindOne;
    }
});

test('POST /api/auth/forgot-password returns the same response for an unknown account', async () => {
    const originalFindOne = Staff.findOne;
    Staff.findOne = async () => null;
    sendMailImplementation = async () => {
        assert.fail('No reset email should be sent for an unknown account');
    };

    try {
        await withServer(async (baseUrl) => {
            const { response, body } = await postJson(baseUrl, '/api/auth/forgot-password', {
                email: 'unknown@example.test'
            });
            assert.equal(response.status, 200);
            assert.deepEqual(body, {
                message: 'If an account with that email exists, a password reset code has been sent.'
            });
        });
    } finally {
        Staff.findOne = originalFindOne;
    }
});

test('POST /api/auth/forgot-password keeps the generic response when email delivery fails', async () => {
    const originalFindOne = Staff.findOne;
    const originalConsoleError = console.error;
    const email = 'user@example.test';
    const user = {
        email,
        resetPasswordOtp: null,
        resetPasswordOtpExpires: null,
        async save() {
            this.saveCount = (this.saveCount || 0) + 1;
        }
    };
    Staff.findOne = async () => user;
    sendMailImplementation = async () => {
        throw Object.assign(new Error('Gmail authentication failed'), { code: 'EAUTH' });
    };
    console.error = () => {};

    try {
        await withServer(async (baseUrl) => {
            const { response, body } = await postJson(baseUrl, '/api/auth/forgot-password', { email });
            assert.equal(response.status, 200);
            assert.deepEqual(body, {
                message: 'If an account with that email exists, a password reset code has been sent.'
            });
        });

        assert.equal(user.resetPasswordOtp, null);
        assert.equal(user.resetPasswordOtpExpires, null);
        assert.equal(user.saveCount, 2);
    } finally {
        Staff.findOne = originalFindOne;
        console.error = originalConsoleError;
    }
});

test('POST /api/auth/reset-password updates the password and consumes a valid code', async () => {
    const originalFindOne = Staff.findOne;
    const email = 'user@example.test';
    const oldPassword = await bcrypt.hash('OldPass123!', 4);
    const user = {
        email,
        password: oldPassword,
        resetPasswordOtp: await bcrypt.hash('123456', 4),
        resetPasswordOtpExpires: new Date(Date.now() + 60_000),
        async save() {
            this.saveCount = (this.saveCount || 0) + 1;
        }
    };
    Staff.findOne = findOneWithResetFields(user, email);

    try {
        await withServer(async (baseUrl) => {
            const { response, body } = await postJson(baseUrl, '/api/auth/reset-password', {
                email,
                otp: '123456',
                newPassword: 'NewStrongPass123!'
            });
            assert.equal(response.status, 200);
            assert.deepEqual(body, {
                message: 'Password reset successfully. You can now sign in.'
            });
        });

        assert.notEqual(user.password, oldPassword);
        assert.equal(await bcrypt.compare('NewStrongPass123!', user.password), true);
        assert.equal(user.resetPasswordOtp, null);
        assert.equal(user.resetPasswordOtpExpires, null);
        assert.equal(user.saveCount, 1);
    } finally {
        Staff.findOne = originalFindOne;
    }
});

test('POST /api/auth/reset-password rejects weak and overlong passwords before account lookup', async () => {
    const originalFindOne = Staff.findOne;
    Staff.findOne = async () => {
        assert.fail('Invalid passwords must be rejected before account lookup');
    };

    try {
        await withServer(async (baseUrl) => {
            for (const newPassword of ['password', `StrongPass123!${'a'.repeat(60)}`]) {
                const { response, body } = await postJson(baseUrl, '/api/auth/reset-password', {
                    email: 'user@example.test',
                    otp: '123456',
                    newPassword
                });
                assert.equal(response.status, 400);
                assert.match(body.message, /Password must be 8-72 bytes/);
            }
        });
    } finally {
        Staff.findOne = originalFindOne;
    }
});

for (const scenario of [
    { article: 'a', name: 'wrong code', storedOtp: '654321', expiresAt: Date.now() + 60_000 },
    { article: 'an', name: 'expired code', storedOtp: '123456', expiresAt: Date.now() - 1 }
]) {
    test(`POST /api/auth/reset-password rejects ${scenario.article} ${scenario.name}`, async () => {
        const originalFindOne = Staff.findOne;
        const email = 'user@example.test';
        const oldPassword = await bcrypt.hash('OldPass123!', 4);
        const user = {
            email,
            password: oldPassword,
            resetPasswordOtp: await bcrypt.hash(scenario.storedOtp, 4),
            resetPasswordOtpExpires: new Date(scenario.expiresAt),
            async save() {
                this.saveCount = (this.saveCount || 0) + 1;
            }
        };
        Staff.findOne = findOneWithResetFields(user, email);

        try {
            await withServer(async (baseUrl) => {
                const { response, body } = await postJson(baseUrl, '/api/auth/reset-password', {
                    email,
                    otp: '123456',
                    newPassword: 'NewStrongPass123!'
                });
                assert.equal(response.status, 400);
                assert.deepEqual(body, { message: 'Invalid or expired password reset code' });
            });

            assert.equal(user.password, oldPassword);
            assert.equal(user.saveCount, undefined);
        } finally {
            Staff.findOne = originalFindOne;
        }
    });
}
