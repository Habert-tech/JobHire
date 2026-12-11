const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const passport = require('passport');
const FacebookStrategy = require('passport-facebook').Strategy;
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Staff = require('../models/Staff');
const authController = require('../controllers/authController');
const authRoutes = require('../routes/authRoutes');
const { getFacebookCallbackUrl } = require('../utils/oauthUrls');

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
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

test('POST /api/auth/login returns a token and user for valid credentials', async () => {
    const originalFindOne = Staff.findOne;
    const originalJwtSecret = process.env.JWT_SECRET;
    const staff = {
        _id: '507f1f77bcf86cd799439011',
        email: 'user@example.test',
        password: await bcrypt.hash('correct-password', 4),
        displayName: 'JobHire User',
        role: 'jobseeker',
        isVerified: true,
        accountStatus: 'active'
    };
    Staff.findOne = async (filter) => {
        assert.deepEqual(filter, { email: 'user@example.test' });
        return staff;
    };
    process.env.JWT_SECRET = 'auth-login-test-secret';

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: ' user@example.test ', password: 'correct-password' })
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.equal(typeof body.token, 'string');
            assert.deepEqual(body.user, {
                id: staff._id,
                displayName: 'JobHire User',
                email: 'user@example.test',
                avatar: null,
                role: 'jobseeker'
            });
            assert.equal(Object.hasOwn(body, 'password'), false);
        });
    } finally {
        Staff.findOne = originalFindOne;
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalJwtSecret;
        }
    }
});

test('POST /api/auth/login rejects invalid credentials without issuing a token', async () => {
    const originalFindOne = Staff.findOne;
    const staff = {
        email: 'user@example.test',
        password: await bcrypt.hash('correct-password', 4),
        accountStatus: 'active'
    };
    Staff.findOne = async () => staff;

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: staff.email, password: 'wrong-password' })
            });
            const body = await response.json();

            assert.equal(response.status, 401);
            assert.deepEqual(body, { message: 'Invalid email or password' });
        });
    } finally {
        Staff.findOne = originalFindOne;
    }
});

test('POST /api/auth/register rejects invalid fields before sending email', async () => {
    const originalFindOne = Staff.findOne;
    Staff.findOne = async () => {
        assert.fail('Invalid registration must not query or create an account');
    };

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: '', email: 'invalid', password: '' })
            });

            assert.equal(response.status, 400);
            assert.deepEqual(await response.json(), {
                message: 'Name, valid email, and password are required'
            });
        });
    } finally {
        Staff.findOne = originalFindOne;
    }
});

test('POST /api/auth/register rejects privileged account roles', async () => {
    const originalFindOne = Staff.findOne;
    Staff.findOne = async () => {
        assert.fail('Invalid registration role must not query or create an account');
    };

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: 'JobHire User',
                    email: 'user@example.test',
                    password: 'strong-password',
                    role: 'admin'
                })
            });

            assert.equal(response.status, 400);
            assert.deepEqual(await response.json(), {
                message: 'Role must be jobseeker or employer'
            });
        });
    } finally {
        Staff.findOne = originalFindOne;
    }
});

test('POST /api/auth/verify-otp verifies a valid code and returns auth data', async () => {
    const originalFindOne = Staff.findOne;
    const originalJwtSecret = process.env.JWT_SECRET;
    const staff = {
        _id: '507f1f77bcf86cd799439011',
        email: 'user@example.test',
        name: 'JobHire User',
        role: 'recruiter',
        otp: '123456',
        otpExpiry: new Date(Date.now() + 60_000),
        async save() {}
    };
    Staff.findOne = async (filter) => {
        assert.deepEqual(filter, { email: staff.email });
        return staff;
    };
    process.env.JWT_SECRET = 'auth-otp-test-secret';

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/verify-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: staff.email, otp: '123456' })
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.equal(typeof body.token, 'string');
            assert.equal(body.user.id, staff._id);
            assert.equal(body.user.role, 'employer');
            assert.equal(staff.isVerified, true);
            assert.equal(staff.otp, null);
            assert.equal(staff.otpExpiry, null);
        });
    } finally {
        Staff.findOne = originalFindOne;
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalJwtSecret;
        }
    }
});

test('POST /api/auth/employer-upgrade persists the employer role and returns it', async () => {
    const originalFindById = Staff.findById;
    const originalJwtSecret = process.env.JWT_SECRET;
    const account = {
        _id: '507f1f77bcf86cd799439011',
        name: 'JobHire User',
        email: 'user@example.test',
        role: 'student',
        accountStatus: 'active',
        async save() {
            this.saved = true;
        }
    };
    let lookupCount = 0;
    Staff.findById = (id) => {
        assert.equal(String(id), account._id);
        lookupCount += 1;
        if (lookupCount === 1) {
            return {
                select: async (fields) => {
                    assert.equal(fields, '_id role accountStatus');
                    return account;
                }
            };
        }
        return account;
    };
    process.env.JWT_SECRET = 'auth-upgrade-test-secret';

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/employer-upgrade`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${jwt.sign(
                        { id: account._id, role: 'admin' },
                        process.env.JWT_SECRET
                    )}`
                }
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.equal(account.role, 'employer');
            assert.equal(account.saved, true);
            assert.equal(body.user.role, 'employer');
        });
    } finally {
        Staff.findById = originalFindById;
        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalJwtSecret;
        }
    }
});

test('Facebook OAuth reports missing configuration and provides an error fallback', async () => {
    const appId = process.env.FACEBOOK_APP_ID;
    const appSecret = process.env.FACEBOOK_APP_SECRET;
    const clientSecret = process.env.FACEBOOK_CLIENT_SECRET;
    delete process.env.FACEBOOK_APP_ID;
    delete process.env.FACEBOOK_APP_SECRET;
    delete process.env.FACEBOOK_CLIENT_SECRET;

    try {
        await withServer(async (baseUrl) => {
            for (const route of ['/api/auth/facebook', '/api/auth/facebook/callback']) {
                const response = await fetch(`${baseUrl}${route}`);
                const message = await response.text();
                assert.equal(response.status, 503);
                assert.match(message, /Facebook sign-in is not configured/);
                assert.match(message, /FACEBOOK_APP_ID/);
            }

            const fallbackResponse = await fetch(`${baseUrl}/api/auth/facebook/error`, {
                redirect: 'manual'
            });
            if (fallbackResponse.status === 401) {
                assert.match(
                    await fallbackResponse.text(),
                    /Facebook sign-in could not be completed/
                );
            } else {
                assert.equal(fallbackResponse.status, 302);
                assert.match(
                    fallbackResponse.headers.get('location'),
                    /\/login\?error=facebook_failed$/
                );
            }
        });
    } finally {
        if (appId === undefined) {
            delete process.env.FACEBOOK_APP_ID;
        } else {
            process.env.FACEBOOK_APP_ID = appId;
        }
        if (appSecret === undefined) {
            delete process.env.FACEBOOK_APP_SECRET;
        } else {
            process.env.FACEBOOK_APP_SECRET = appSecret;
        }
        if (clientSecret === undefined) {
            delete process.env.FACEBOOK_CLIENT_SECRET;
        } else {
            process.env.FACEBOOK_CLIENT_SECRET = clientSecret;
        }
    }
});

test('configured Facebook route redirects to the provider with the matching callback', async () => {
    const appId = process.env.FACEBOOK_APP_ID;
    const appSecret = process.env.FACEBOOK_APP_SECRET;
    const clientSecret = process.env.FACEBOOK_CLIENT_SECRET;
    const callbackUrl = 'http://localhost:5000/api/auth/facebook/callback';
    process.env.FACEBOOK_APP_ID = 'test-facebook-app-id';
    delete process.env.FACEBOOK_APP_SECRET;
    process.env.FACEBOOK_CLIENT_SECRET = 'test-facebook-app-secret';
    passport.use(new FacebookStrategy({
        clientID: process.env.FACEBOOK_APP_ID,
        clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
        callbackURL: callbackUrl,
        profileFields: ['id', 'displayName', 'emails']
    }, (accessToken, refreshToken, profile, done) => done(null, profile)));

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/auth/facebook`, {
                redirect: 'manual'
            });
            assert.equal(response.status, 302);
            const target = new URL(response.headers.get('location'));
            assert.equal(target.hostname, 'www.facebook.com');
            assert.equal(target.searchParams.get('client_id'), 'test-facebook-app-id');
            assert.equal(target.searchParams.get('redirect_uri'), callbackUrl);
            assert.equal(target.searchParams.get('scope'), 'email');
        });
    } finally {
        passport.unuse('facebook');
        if (appId === undefined) {
            delete process.env.FACEBOOK_APP_ID;
        } else {
            process.env.FACEBOOK_APP_ID = appId;
        }
        if (appSecret === undefined) {
            delete process.env.FACEBOOK_APP_SECRET;
        } else {
            process.env.FACEBOOK_APP_SECRET = appSecret;
        }
        if (clientSecret === undefined) {
            delete process.env.FACEBOOK_CLIENT_SECRET;
        } else {
            process.env.FACEBOOK_CLIENT_SECRET = clientSecret;
        }
    }
});

test('Facebook callback overrides match the mounted API route', () => {
    assert.equal(
        getFacebookCallbackUrl(
            'http://localhost:5000/auth/facebook/callback',
            'http://localhost:5000'
        ),
        'http://localhost:5000/api/auth/facebook/callback'
    );
    assert.equal(
        getFacebookCallbackUrl(null, 'https://api.jobhire.example'),
        'https://api.jobhire.example/api/auth/facebook/callback'
    );
    assert.throws(
        () => getFacebookCallbackUrl('http://localhost:5000/facebook/callback', 'http://localhost:5000'),
        /FACEBOOK_CALLBACK_URL must use \/api\/auth\/facebook\/callback/
    );
});

test('OAuth success redirects to the configured frontend dashboard or local default', () => {
    const clientUrl = process.env.CLIENT_URL;
    const frontendUrl = process.env.FRONTEND_URL;
    const redirectedUrls = [];
    const response = {
        redirect(url) {
            redirectedUrls.push(url);
            return this;
        },
        status() {
            assert.fail('OAuth success must not return JSON');
        },
        json() {
            assert.fail('OAuth success must not return JSON');
        }
    };

    try {
        delete process.env.CLIENT_URL;
        delete process.env.FRONTEND_URL;
        authController.oauthSuccess({}, response);
        process.env.CLIENT_URL = 'https://jobs.example/';
        authController.oauthSuccess({}, response);

        assert.deepEqual(redirectedUrls, [
            'http://localhost:5173/dashboard',
            'https://jobs.example/dashboard'
        ]);
    } finally {
        if (clientUrl === undefined) {
            delete process.env.CLIENT_URL;
        } else {
            process.env.CLIENT_URL = clientUrl;
        }
        if (frontendUrl === undefined) {
            delete process.env.FRONTEND_URL;
        } else {
            process.env.FRONTEND_URL = frontendUrl;
        }
    }
});

test('session endpoint serializes the authenticated Passport user', () => {
    const result = {};
    const response = {
        status(code) {
            result.status = code;
            return this;
        },
        json(body) {
            result.body = body;
            return this;
        }
    };

    authController.getSession({
        isAuthenticated: () => true,
        user: { _id: 'staff-id', name: 'JobHire User', email: 'user@example.com' }
    }, response);

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, {
        authenticated: true,
        user: {
            id: 'staff-id',
            displayName: 'JobHire User',
            email: 'user@example.com',
            avatar: null,
            role: null
        }
    });
});
