const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Staff = require('../models/Staff');

async function protect(req, res, next) {
    let userId;
    if (typeof req.isAuthenticated === 'function' && req.isAuthenticated()) {
        userId = req.user?.id || req.user?._id || req.user?.sub;
    } else {
        const authorization = req.headers.authorization;
        const match = typeof authorization === 'string' && authorization.match(/^Bearer\s+(.+)$/i);
        if (!match) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        if (!process.env.JWT_SECRET) {
            return res.status(500).json({ message: 'JWT authentication is not configured' });
        }

        try {
            const decoded = jwt.verify(match[1], process.env.JWT_SECRET);
            if (!decoded || typeof decoded !== 'object' || !(decoded.id || decoded.sub)) {
                return res.status(401).json({ message: 'Unauthorized: Invalid token' });
            }
            userId = decoded.id || decoded.sub;
        } catch (error) {
            return res.status(401).json({ message: 'Unauthorized: Invalid token' });
        }
    }

    if (!mongoose.isValidObjectId(userId)) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const accountQuery = Staff.findById(userId);
        const user = accountQuery && typeof accountQuery.select === 'function'
            ? await accountQuery.select('_id role accountStatus')
            : await accountQuery;
        if (!user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        if (user.accountStatus === 'suspended') {
            return res.status(403).json({ message: 'Account suspended' });
        }
        req.user = user;
        return next();
    } catch (error) {
        return next(error);
    }
}

function authorizeRoles(...roles) {
    const allowedRoles = roles.map((role) => (
        typeof role === 'string' ? role.trim().toLowerCase() : ''
    ));

    if (!allowedRoles.length || allowedRoles.some((role) => !role)) {
        throw new TypeError('authorizeRoles requires one or more valid role names');
    }

    return async function roleAuthorization(req, res, next) {
        const userId = req.user?.id || req.user?._id || req.user?.sub;
        if (!mongoose.isValidObjectId(userId)) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        try {
            const user = await Staff.findById(userId);
            if (!user) {
                return res.status(401).json({ message: 'Unauthorized' });
            }

            const role = typeof user.role === 'string' ? user.role.trim().toLowerCase() : '';
            if (!allowedRoles.includes(role)) {
                return res.status(403).json({ message: 'Forbidden: Insufficient role' });
            }

            req.user = user;
            return next();
        } catch (error) {
            return next(error);
        }
    };
}

module.exports = { protect, authorizeRoles };
