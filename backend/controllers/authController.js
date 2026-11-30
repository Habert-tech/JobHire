function serializeUser(user) {
    if (!user) {
        return null;
    }

    return {
        id: user.id || user._id,
        displayName: user.displayName || user.name,
        email: user.email,
        avatar: user.avatar || null,
        role: user.role || null
    };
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

module.exports = { getSession, oauthSuccess, logout };
