const express = require('express');
const passport = require('passport');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();
const frontendUrl = (
    process.env.CLIENT_URL
    || process.env.FRONTEND_URL
    || 'http://localhost:5173'
).replace(/\/+$/, '');
const loginUrl = `${frontendUrl.replace(/\/+$/, '')}/login`;
const facebookFailureUrl = `${loginUrl}?error=facebook_failed`;

function requireOAuthConfiguration(provider, nameGroups) {
    return (req, res, next) => {
        const missing = nameGroups
            .filter((group) => {
                const names = Array.isArray(group) ? group : [group];
                return !names.some((name) => process.env[name]?.trim());
            })
            .map((group) => Array.isArray(group) ? group.join(' or ') : group);
        if (missing.length > 0) {
            return res.status(503).type('text/plain').send(
                `${provider} sign-in is not configured. Set ${missing.join(' and ')} in backend/.env.`
            );
        }
        return next();
    };
}

const requireFacebookConfiguration = requireOAuthConfiguration(
    'Facebook',
    ['FACEBOOK_APP_ID', ['FACEBOOK_APP_SECRET', 'FACEBOOK_CLIENT_SECRET']]
);
const requireGoogleConfiguration = requireOAuthConfiguration(
    'Google',
    ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
);

router.get(
    '/google',
    requireGoogleConfiguration,
    passport.authenticate('google', { scope: ['profile', 'email'] })
);
router.get(
    '/google/callback',
    requireGoogleConfiguration,
    passport.authenticate('google', { failureRedirect: loginUrl }),
    authController.oauthSuccess
);
router.get(
    '/facebook',
    requireFacebookConfiguration,
    passport.authenticate('facebook', { scope: ['email'] })
);
router.get(
    '/facebook/callback',
    requireFacebookConfiguration,
    passport.authenticate('facebook', { failureRedirect: facebookFailureUrl }),
    authController.oauthSuccess
);
router.get('/facebook/error', (req, res) => {
    if (frontendUrl) {
        return res.redirect(facebookFailureUrl);
    }
    return res.status(401).type('text/plain').send(
        'Facebook sign-in could not be completed. Please return to the JobHire login page and try again.'
    );
});
router.get('/session', authController.getSession);
router.get('/status', authController.getSession);
router.post('/login', authController.login);
router.post('/register', authController.register);
router.post('/verify-otp', authController.verifyOtp);
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);
router.get('/me', protect, authController.getCurrentUser);
router.post('/employer-upgrade', protect, authController.upgradeToEmployer);
router.post('/logout', authController.logout);

module.exports = router;
