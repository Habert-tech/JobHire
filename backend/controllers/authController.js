const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Staff = require('../models/Staff');
const generateToken = require('../utils/generateToken');
const sendEmail = require('../utils/sendEmail');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_LIFETIME_MS = 10 * 60 * 1000;
const FORGOT_PASSWORD_MESSAGE = 'If an account with that email exists, a password reset code has been sent.';
const PASSWORD_RESET_RULES_MESSAGE = (
    'Password must be 8-72 bytes and include uppercase and lowercase letters, a number, and a symbol.'
);

function getPasswordResetValidationError(password) {
    if (
        password.length < 8
        || Buffer.byteLength(password, 'utf8') > 72
        || !/[a-z]/.test(password)
        || !/[A-Z]/.test(password)
        || !/\d/.test(password)
        || !/[^A-Za-z0-9]/.test(password)
    ) {
        return PASSWORD_RESET_RULES_MESSAGE;
    }
    return null;
}

function serializeUser(user) {
    if (!user) {
        return null;
    }

    const role = user.role ? Staff.normalizeRole(user.role) : '';
    return {
        id: user.id || user._id,
        displayName: user.displayName || user.name,
        email: user.email,
        avatar: user.avatar || null,
        role: role || null
    };
}

async function login(req, res, next) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
        return res.status(400).json({ message: 'Email and password are required' });
    }

    try {
        const staff = await Staff.findOne({ email });
        if (!staff?.password || !(await bcrypt.compare(password, staff.password))) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        if (staff.isVerified === false) {
            return res.status(403).json({ message: 'Please verify your email before signing in' });
        }
        if (staff.accountStatus === 'suspended') {
            return res.status(403).json({ message: 'Account suspended' });
        }

        return res.status(200).json({
            token: generateToken(staff.id || staff._id),
            user: serializeUser(staff)
        });
    } catch (error) {
        return next(error);
    }
}

async function register(req, res, next) {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role === undefined
        ? Staff.ROLES.JOBSEEKER
        : Staff.normalizeRole(req.body.role);

    if (!name || !EMAIL_PATTERN.test(email) || !password) {
        return res.status(400).json({ message: 'Name, valid email, and password are required' });
    }
    if (![Staff.ROLES.JOBSEEKER, Staff.ROLES.EMPLOYER].includes(role)) {
        return res.status(400).json({ message: 'Role must be jobseeker or employer' });
    }

    try {
        if (await Staff.findOne({ email })) {
            return res.status(409).json({ message: 'An account with this email already exists' });
        }

        const otp = crypto.randomInt(100000, 1000000).toString();
        await sendEmail({
            to: email,
            subject: 'Verify your JobHire account',
            text: `Your JobHire verification code is ${otp}. It expires in 10 minutes.`
        });

        await Staff.create({
            name,
            displayName: name,
            email,
            role,
            password: await bcrypt.hash(password, 10),
            otp,
            otpExpiry: new Date(Date.now() + OTP_LIFETIME_MS),
            isVerified: false
        });

        return res.status(201).json({ message: 'Verification code sent' });
    } catch (error) {
        return next(error);
    }
}

async function verifyOtp(req, res, next) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';

    if (!EMAIL_PATTERN.test(email) || !otp) {
        return res.status(400).json({ message: 'A valid email and verification code are required' });
    }

    try {
        const staff = await Staff.findOne({ email });
        if (!staff || !staff.otp || staff.otp !== otp || !staff.otpExpiry || staff.otpExpiry <= new Date()) {
            return res.status(400).json({ message: 'Invalid or expired verification code' });
        }

        staff.isVerified = true;
        staff.otp = null;
        staff.otpExpiry = null;
        await staff.save();

        return res.status(200).json({
            token: generateToken(staff.id || staff._id),
            user: serializeUser(staff)
        });
    } catch (error) {
        return next(error);
    }
}

async function forgotPassword(req, res, next) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    if (!EMAIL_PATTERN.test(email)) {
        return res.status(400).json({ message: 'A valid email address is required' });
    }

    try {
        const staff = await Staff.findOne({ email });
        if (staff) {
            const otp = crypto.randomInt(100000, 1000000).toString();
            staff.resetPasswordOtp = await bcrypt.hash(otp, 10);
            staff.resetPasswordOtpExpires = new Date(Date.now() + OTP_LIFETIME_MS);
            await staff.save();

            try {
                await sendEmail({
                    to: email,
                    subject: 'Reset your JobHire password',
                    text: `Your JobHire password reset code is ${otp}. It expires in 10 minutes.`
                });
            } catch (error) {
                staff.resetPasswordOtp = null;
                staff.resetPasswordOtpExpires = null;
                await staff.save();
                const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
                console.error(`[Auth] Password reset email delivery failed; returning generic response (${code}).`);
            }
        }

        return res.status(200).json({ message: FORGOT_PASSWORD_MESSAGE });
    } catch (error) {
        return next(error);
    }
}

async function resetPassword(req, res, next) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!EMAIL_PATTERN.test(email)) {
        return res.status(400).json({ message: 'A valid email address is required' });
    }
    if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ message: 'Enter the 6-digit password reset code' });
    }
    const passwordError = getPasswordResetValidationError(newPassword);
    if (passwordError) {
        return res.status(400).json({ message: passwordError });
    }

    try {
        const staff = await Staff.findOne({ email })
            .select('+resetPasswordOtp +resetPasswordOtpExpires');
        const expiresAt = staff?.resetPasswordOtpExpires
            ? new Date(staff.resetPasswordOtpExpires).getTime()
            : Number.NaN;
        const validOtp = Boolean(
            staff
            && staff.resetPasswordOtp
            && Number.isFinite(expiresAt)
            && expiresAt > Date.now()
            && await bcrypt.compare(otp, staff.resetPasswordOtp)
        );
        if (!validOtp) {
            return res.status(400).json({ message: 'Invalid or expired password reset code' });
        }

        staff.password = await bcrypt.hash(newPassword, 10);
        staff.resetPasswordOtp = null;
        staff.resetPasswordOtpExpires = null;
        await staff.save();

        return res.status(200).json({ message: 'Password reset successfully. You can now sign in.' });
    } catch (error) {
        return next(error);
    }
}

async function getCurrentUser(req, res, next) {
    try {
        const userId = req.user?.id || req.user?._id;
        const staff = await Staff.findById(userId);
        if (!staff) {
            return res.status(404).json({ message: 'User not found' });
        }
        return res.status(200).json({ user: serializeUser(staff) });
    } catch (error) {
        return next(error);
    }
}

async function upgradeToEmployer(req, res, next) {
    try {
        const userId = req.user?.id || req.user?._id;
        const staff = await Staff.findById(userId);
        if (!staff) {
            return res.status(404).json({ message: 'User not found' });
        }

        const currentRole = Staff.normalizeRole(staff.role);
        if (currentRole !== Staff.ROLES.JOBSEEKER && currentRole !== Staff.ROLES.EMPLOYER) {
            return res.status(403).json({ message: 'This account cannot be upgraded to employer' });
        }

        staff.role = Staff.ROLES.EMPLOYER;
        await staff.save();
        return res.status(200).json({ user: serializeUser(staff) });
    } catch (error) {
        return next(error);
    }
}

function getSession(req, res) {
    const authenticated = typeof req.isAuthenticated === 'function' && req.isAuthenticated();
    return res.status(200).json({
        authenticated,
        user: authenticated ? serializeUser(req.user) : null
    });
}

function oauthSuccess(req, res) {
    const frontendUrl = (
        process.env.CLIENT_URL
        || process.env.FRONTEND_URL
        || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    return res.redirect(`${frontendUrl}/dashboard`);
}

function logout(req, res, next) {
    const destroySession = () => {
        if (!req.session) {
            res.clearCookie('connect.sid', { path: '/' });
            return res.status(200).json({ message: 'Logged out' });
        }

        const cookie = req.session.cookie;
        const cookieOptions = {
            path: cookie.path,
            httpOnly: cookie.httpOnly,
            secure: cookie.secure,
            sameSite: cookie.sameSite
        };

        req.session.destroy((error) => {
            if (error) {
                return next(error);
            }
            res.clearCookie('connect.sid', cookieOptions);
            return res.status(200).json({ message: 'Logged out' });
        });
    };

    if (typeof req.logout === 'function') {
        return req.logout((error) => {
            if (error) {
                return next(error);
            }
            return destroySession();
        });
    }

    return destroySession();
}

module.exports = {
    login,
    register,
    verifyOtp,
    forgotPassword,
    resetPassword,
    getCurrentUser,
    upgradeToEmployer,
    getSession,
    oauthSuccess,
    logout
};
