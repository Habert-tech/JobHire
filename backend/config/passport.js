const passport = require('passport');
const FacebookStrategy = require('passport-facebook').Strategy;
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const Staff = require('../models/Staff');
const { getFacebookCallbackUrl } = require('../utils/oauthUrls');

const backendUrl = (
    process.env.BACKEND_URL
    || process.env.RENDER_EXTERNAL_URL
    || `http://localhost:${process.env.PORT || 5000}`
).replace(/\/+$/, '');

const googleCallbackUrl = process.env.GOOGLE_CALLBACK_URL?.trim()
    || `${backendUrl}/api/auth/google/callback`;

const facebookAppSecret = process.env.FACEBOOK_APP_SECRET?.trim()
    || process.env.FACEBOOK_CLIENT_SECRET?.trim();

const findOrCreateStaff = async (providerId, providerField, profile) => {
    const displayName = profile.displayName || 'New User';
    const avatar = profile.photos && profile.photos[0] && profile.photos[0].value;
    let staff = await Staff.findOne({ [providerField]: providerId });
    if (staff) {
        if (displayName !== 'New User') {
            staff.displayName = displayName;
            staff.name = displayName;
        }
        if (avatar) {
            staff.avatar = avatar;
        }
        await staff.save();
        return staff;
    }

    const email = profile.emails && profile.emails[0] && profile.emails[0].value;
    if (!email) {
        throw new Error('The provider did not return an email address');
    }

    staff = await Staff.findOne({ email });
    if (staff) {
        if (staff[providerField] && staff[providerField] !== providerId) {
            throw new Error('This email is already linked to another provider account');
        }

        staff[providerField] = providerId;
        staff.isVerified = true;
        staff.displayName = displayName;
        staff.name = displayName;
        if (avatar) {
            staff.avatar = avatar;
        }
        await staff.save();
        return staff;
    }

    return Staff.create({
        [providerField]: providerId,
        email,
        name: displayName,
        displayName,
        ...(avatar && { avatar }),
        isVerified: true
    });
};

if (process.env.FACEBOOK_APP_ID?.trim() && facebookAppSecret) {
    passport.use(new FacebookStrategy({
        clientID: process.env.FACEBOOK_APP_ID,
        clientSecret: facebookAppSecret,
        callbackURL: getFacebookCallbackUrl(process.env.FACEBOOK_CALLBACK_URL, backendUrl),
        profileFields: ['id', 'displayName', 'emails']
    }, async (accessToken, refreshToken, profile, done) => {
        try {
            const staff = await findOrCreateStaff(profile.id, 'facebookId', profile);
            done(null, staff);
        } catch (error) {
            done(error);
        }
    }));
}

if (process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()) {
    passport.use(new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: googleCallbackUrl
    }, async (accessToken, refreshToken, profile, done) => {
        try {
            const staff = await findOrCreateStaff(profile.id, 'googleId', profile);
            done(null, staff);
        } catch (error) {
            done(error);
        }
    }));
}

module.exports = passport;