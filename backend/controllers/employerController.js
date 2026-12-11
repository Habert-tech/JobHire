const mongoose = require('mongoose');
const Application = require('../models/Application');
const Job = require('../models/Job');
const Organization = require('../models/Organization');

const ORGANIZATION_FIELDS = [
    'name',
    'type',
    'logo',
    'description',
    'website',
    'officialEmail',
    'country',
    'location',
    'industry'
];

const EMPLOYER_APPLICATION_STATUSES = Application.STATUSES;

const APPLICANT_PROFILE_FIELDS = [
    'name',
    'displayName',
    'email',
    'avatar',
    'headline',
    'skills',
    'phone',
    'location',
    'workModePreference',
    'linkedinUrl',
    'portfolioUrl',
    'tiktokUrl',
    'instagramUrl',
    'youtubeUrl',
    'furtherInfo'
].join(' ');

function getUserId(req) {
    return req.user?.id || req.user?._id || req.user?.sub;
}

function isValidId(id) {
    return mongoose.isValidObjectId(id);
}

function pickFields(body, fields) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return {};
    }

    return Object.fromEntries(
        fields
            .filter((field) => Object.hasOwn(body, field))
            .map((field) => [field, body[field]])
    );
}

function forwardError(error, res, next) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
        res.statusCode = 400;
    } else if (error.code === 11000) {
        res.statusCode = 409;
    }
    return next(error);
}

async function createOrganization(req, res, next) {
    try {
        const owner = getUserId(req);
        const existingOrganization = await Organization.findOne({ owner });
        if (existingOrganization) {
            return res.status(409).json({ message: 'An organization profile already exists' });
        }

        const organization = await Organization.create({
            ...pickFields(req.body, ORGANIZATION_FIELDS),
            owner,
            verificationStatus: 'pending'
        });
        return res.status(201).json(organization);
    } catch (error) {
        return forwardError(error, res, next);
    }
}

async function getMyOrganization(req, res, next) {
    try {
        const organization = await Organization.findOne({ owner: getUserId(req) });
        if (!organization) {
            return res.status(404).json({ message: 'Organization profile not found' });
        }
        return res.status(200).json(organization);
    } catch (error) {
        return next(error);
    }
}

async function updateMyOrganization(req, res, next) {
    const updates = pickFields(req.body, ORGANIZATION_FIELDS);
    if (!Object.keys(updates).length) {
        return res.status(400).json({ message: 'No valid organization fields provided' });
    }

    try {
        const organization = await Organization.findOneAndUpdate(
            { owner: getUserId(req) },
            { $set: { ...updates, verificationStatus: 'pending' } },
            { returnDocument: 'after', runValidators: true }
        );
        if (!organization) {
            return res.status(404).json({ message: 'Organization profile not found' });
        }
        return res.status(200).json(organization);
    } catch (error) {
        return forwardError(error, res, next);
    }
}

async function getMyJobs(req, res, next) {
    try {
        const jobs = await Job.find({ postedBy: getUserId(req) }).sort({ createdAt: -1 });
        return res.status(200).json(jobs);
    } catch (error) {
        return next(error);
    }
}

async function getJobApplications(req, res, next) {
    if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Job not found' });
    }

    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && !Application.STATUSES.includes(status)) {
        return res.status(400).json({ message: 'Invalid application status filter' });
    }

    try {
        const job = await Job.findOne({
            _id: req.params.id,
            postedBy: getUserId(req)
        });
        if (!job) {
            return res.status(404).json({ message: 'Job not found' });
        }

        const filter = { job: job._id, withdrawnAt: { $exists: false } };
        if (status) {
            filter.status = status;
        }
        const applications = await Application.find(filter)
            .populate('applicant', APPLICANT_PROFILE_FIELDS)
            .select('+recruiterNotes')
            .sort({ createdAt: -1 });
        return res.status(200).json(applications);
    } catch (error) {
        return next(error);
    }
}

function normalizeInterview(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }

    const date = new Date(value.date);
    const time = typeof value.time === 'string' ? value.time.trim() : '';
    const type = typeof value.type === 'string' ? value.type.trim() : '';
    const status = typeof value.status === 'string' ? value.status.trim() : 'scheduled';
    const locationOrLink = typeof value.locationOrLink === 'string'
        ? value.locationOrLink.trim()
        : '';
    const instructions = typeof value.instructions === 'string'
        ? value.instructions.trim()
        : '';

    if (
        Number.isNaN(date.getTime())
        || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        || !Application.INTERVIEW_TYPES.includes(type)
        || !Application.INTERVIEW_STATUSES.includes(status)
        || locationOrLink.length > 500
        || instructions.length > 2000
    ) {
        return null;
    }

    return { date, time, type, status, locationOrLink, instructions };
}

async function updateApplication(req, res, next) {
    if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Application not found' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : {};
    const updates = {};

    if (Object.hasOwn(body, 'status')) {
        if (!EMPLOYER_APPLICATION_STATUSES.includes(body.status)) {
            return res.status(400).json({ message: 'Invalid employer application status' });
        }
        updates.status = body.status;
    }

    if (Object.hasOwn(body, 'recruiterNotes')) {
        if (typeof body.recruiterNotes !== 'string' || body.recruiterNotes.length > 5000) {
            return res.status(400).json({ message: 'Recruiter notes must be 5000 characters or fewer' });
        }
        updates.recruiterNotes = body.recruiterNotes.trim();
    }

    if (Object.hasOwn(body, 'interview')) {
        const interview = normalizeInterview(body.interview);
        if (!interview) {
            return res.status(400).json({ message: 'Provide a valid interview date, time, and type' });
        }
        updates.interview = interview;
        if (!updates.status) {
            updates.status = 'interview';
        }
    }

    if (!Object.keys(updates).length) {
        return res.status(400).json({ message: 'No valid application fields provided' });
    }

    try {
        const application = await Application.findById(req.params.id);
        if (!application) {
            return res.status(404).json({ message: 'Application not found' });
        }

        const job = await Job.findOne({
            _id: application.job,
            postedBy: getUserId(req)
        });
        if (!job) {
            return res.status(404).json({ message: 'Application not found' });
        }

        if (updates.status === 'interview' && !updates.interview && !application.interview) {
            return res.status(400).json({ message: 'Schedule an interview before setting this status' });
        }

        const updatedApplication = await Application.findOneAndUpdate(
            { _id: req.params.id, job: job._id },
            { $set: updates },
            { returnDocument: 'after', runValidators: true }
        )
            .populate('applicant', APPLICANT_PROFILE_FIELDS)
            .select('+recruiterNotes');

        if (!updatedApplication) {
            return res.status(404).json({ message: 'Application not found' });
        }
        return res.status(200).json(updatedApplication);
    } catch (error) {
        return forwardError(error, res, next);
    }
}

module.exports = {
    createOrganization,
    getMyOrganization,
    updateMyOrganization,
    getMyJobs,
    getJobApplications,
    updateApplication
};
