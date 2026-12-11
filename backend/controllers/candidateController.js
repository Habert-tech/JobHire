const mongoose = require('mongoose');
const Job = require('../models/Job');
const Staff = require('../models/Staff');
const { normalizeOptionalHttpUrl } = require('../utils/urlValidation');

const PROFILE_URL_FIELDS = [
    'linkedinUrl',
    'portfolioUrl',
    'tiktokUrl',
    'instagramUrl',
    'youtubeUrl'
];
const PROFILE_FIELDS = [
    'headline',
    'skills',
    'phone',
    'location',
    'workModePreference',
    ...PROFILE_URL_FIELDS,
    'furtherInfo'
];
const WORK_MODES = ['any', 'remote', 'hybrid', 'on-site'];

function getUserId(req) {
    return req.user?.id || req.user?._id || req.user?.sub;
}

function selectProfile(user) {
    return {
        headline: user.headline || '',
        skills: Array.isArray(user.skills) ? user.skills : [],
        phone: user.phone || '',
        location: user.location || '',
        workModePreference: user.workModePreference || 'any',
        linkedinUrl: user.linkedinUrl || '',
        portfolioUrl: user.portfolioUrl || '',
        tiktokUrl: user.tiktokUrl || '',
        instagramUrl: user.instagramUrl || '',
        youtubeUrl: user.youtubeUrl || '',
        furtherInfo: user.furtherInfo || ''
    };
}

function profileUpdates(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return null;
    }

    const updates = {};
    for (const field of PROFILE_FIELDS) {
        if (!Object.hasOwn(body, field)) {
            continue;
        }

        if (field === 'skills') {
            if (!Array.isArray(body.skills)
                || body.skills.length > 50
                || body.skills.some((skill) => typeof skill !== 'string' || skill.trim().length > 60)) {
                return null;
            }
            updates.skills = body.skills.map((skill) => skill.trim()).filter(Boolean);
            continue;
        }

        if (typeof body[field] !== 'string') {
            return null;
        }

        const value = body[field].trim();
        if (PROFILE_URL_FIELDS.includes(field)) {
            const normalizedUrl = normalizeOptionalHttpUrl(value);
            if (normalizedUrl === null) {
                return null;
            }
            updates[field] = normalizedUrl;
            continue;
        }

        const maxLength = {
            headline: 160,
            phone: 30,
            location: 120,
            furtherInfo: 1000
        }[field] || Infinity;
        if (value.length > maxLength || (field === 'workModePreference' && !WORK_MODES.includes(value))) {
            return null;
        }
        updates[field] = value;
    }

    return updates;
}

async function getProfile(req, res, next) {
    try {
        const user = await Staff.findById(getUserId(req)).select(PROFILE_FIELDS.join(' '));
        if (!user) {
            return res.status(404).json({ message: 'Candidate profile not found' });
        }
        return res.status(200).json(selectProfile(user));
    } catch (error) {
        return next(error);
    }
}

async function updateProfile(req, res, next) {
    const updates = profileUpdates(req.body);
    if (!updates || !Object.keys(updates).length) {
        return res.status(400).json({ message: 'Provide valid candidate profile fields' });
    }

    try {
        const user = await Staff.findByIdAndUpdate(
            getUserId(req),
            { $set: updates },
            { returnDocument: 'after', runValidators: true }
        ).select(PROFILE_FIELDS.join(' '));

        if (!user) {
            return res.status(404).json({ message: 'Candidate profile not found' });
        }
        return res.status(200).json(selectProfile(user));
    } catch (error) {
        if (error.name === 'ValidationError') {
            return res.status(400).json({ message: error.message });
        }
        return next(error);
    }
}

async function getSavedJobs(req, res, next) {
    try {
        const user = await Staff.findById(getUserId(req)).populate({
            path: 'savedJobs',
            select: 'title company location salary jobType status createdAt'
        });
        if (!user) {
            return res.status(404).json({ message: 'Candidate profile not found' });
        }
        return res.status(200).json(user.savedJobs || []);
    } catch (error) {
        return next(error);
    }
}

async function saveJob(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Job not found' });
    }

    try {
        const job = await Job.findById(req.params.id).select('_id');
        if (!job) {
            return res.status(404).json({ message: 'Job not found' });
        }

        const user = await Staff.findByIdAndUpdate(
            getUserId(req),
            { $addToSet: { savedJobs: job._id } },
            { returnDocument: 'after' }
        ).select('savedJobs');

        if (!user) {
            return res.status(404).json({ message: 'Candidate profile not found' });
        }
        return res.status(200).json({ saved: true });
    } catch (error) {
        return next(error);
    }
}

async function unsaveJob(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Job not found' });
    }

    try {
        const user = await Staff.findByIdAndUpdate(
            getUserId(req),
            { $pull: { savedJobs: req.params.id } },
            { returnDocument: 'after' }
        ).select('_id');

        if (!user) {
            return res.status(404).json({ message: 'Candidate profile not found' });
        }
        return res.status(200).json({ saved: false });
    } catch (error) {
        return next(error);
    }
}

module.exports = { getProfile, updateProfile, getSavedJobs, saveJob, unsaveJob };
