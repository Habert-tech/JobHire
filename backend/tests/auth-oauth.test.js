const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const passport = require('passport');
const FacebookStrategy = require('passport-facebook').Strategy;
const authController = require('../controllers/authController');
const authRoutes = require('../routes/authRoutes');
const { getFacebookCallbackUrl } = require('../utils/oauthUrls');

async function withServer(run) {
    const app = express();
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
