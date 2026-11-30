const path = require('path');
const mongoose = require('mongoose');
const Application = require('../models/Application');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const { RESUME_UPLOAD_DIR, removeUploadedFile } = require('../middleware/resumeUpload');
const { isPublicJob } = require('../utils/jobLifecycle');
const { getApplicationMethod } = require('../utils/jobDiscovery');

function getUserId(req) {
    return req.user?.id || req.user?._id || req.user?.sub;
}

function idsMatch(first, second) {
    if (!first || !second) {
        return false;
    }

    function normalizeId(value) {
        if (typeof value?.toHexString === 'function') {
            return value.toHexString();
        }
        if (value?._id) {
            return normalizeId(value._id);
        }
        if (typeof value === 'string') {
            return value;
        }
        return String(value);
    }

    return normalizeId(first) === normalizeId(second);
}

function applicationResponse(application) {
    const response = typeof application.toObject === 'function'
        ? application.toObject()
        : { ...application };
    delete response.resumeStorageKey;
    delete response.recruiterNotes;
    return response;
}

async function rejectUpload(file, res, status, message, next) {
    try {
        await removeUploadedFile(file);
    } catch (error) {
        return next(error);
    }
    return res.status(status).json({ message });
}

async function applyToJob(req, res, next) {
    if (!req.file) {
        return res.status(400).json({ message: 'A resume file is required' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
        return rejectUpload(req.file, res, 404, 'Job not found', next);
    }

    try {
        const job = await Job.findById(req.params.id);
        if (!job) {
            return rejectUpload(req.file, res, 404, 'Job not found', next);
        }
        let organization = job.organization;
        if (organization && !organization.verificationStatus) {
            organization = await Organization.findById(organization._id || organization);
        }
        const jobForVisibility = typeof job.toObject === 'function'
            ? { ...job.toObject(), organization }
            : { ...job, organization };
        if (!isPublicJob(jobForVisibility)) {
            return rejectUpload(req.file, res, 409, 'This job is not accepting applications', next);
        }
        if (getApplicationMethod(job) === 'external') {
            return rejectUpload(
                req.file,
                res,
                409,
                'This vacancy uses an external application link and cannot be submitted through JobHire',
                next
            );
        }
        const now = new Date();
        if (job.openDate && now < new Date(job.openDate)) {
            const openingDate = new Date(job.openDate).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC'
            });
            return rejectUpload(
                req.file,
                res,
                400,
                `Applications open on ${openingDate}.`,
                next
            );
        }
        if (job.deadline && now > new Date(job.deadline)) {
            return rejectUpload(
                req.file,
                res,
                400,
                'The application deadline for this job has passed.',
                next
            );
        }

        const applicant = getUserId(req);
        const existingApplication = await Application.findOne({ job: job._id, applicant });
        if (existingApplication) {
            return rejectUpload(req.file, res, 409, 'You have already applied to this job', next);
        }

        const applicationId = new mongoose.Types.ObjectId();
        const application = await Application.create({
            _id: applicationId,
            job: job._id,
            applicant,
            resumeUrl: `/api/applications/${applicationId}/resume`,
            resumeStorageKey: req.file.filename,
            coverLetter: typeof req.body.coverLetter === 'string' ? req.body.coverLetter.trim() : '',
            status: 'submitted'
        });

        return res.status(201).json(applicationResponse(application));
    } catch (error) {
        try {
            await removeUploadedFile(req.file);
        } catch (cleanupError) {
            return next(cleanupError);
        }

        if (error.code === 11000) {
            return res.status(409).json({ message: 'You have already applied to this job' });
        }
        if (error.name === 'ValidationError') {
            return res.status(400).json({ message: error.message });
        }
        return next(error);
    }
}

async function getMyApplications(req, res, next) {
    try {
        const applications = await Application.find({ applicant: getUserId(req) })
            .populate('job', 'title company location status')
            .sort({ createdAt: -1 });
        return res.status(200).json(applications);
    } catch (error) {
        return next(error);
    }
}

async function withdrawApplication(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Application not found' });
    }

    try {
        const application = await Application.findOneAndUpdate(
            {
                _id: req.params.id,
                applicant: getUserId(req),
                status: { $nin: ['hired', 'rejected', 'withdrawn'] }
            },
            { $set: { status: 'withdrawn' } },
            { returnDocument: 'after', runValidators: true }
        );

        if (application) {
            return res.status(200).json(application);
        }

        const existingApplication = await Application.findOne({
            _id: req.params.id,
            applicant: getUserId(req)
        });
        if (!existingApplication) {
            return res.status(404).json({ message: 'Application not found' });
        }
        return res.status(409).json({ message: 'This application can no longer be withdrawn' });
    } catch (error) {
        return next(error);
    }
}

async function downloadResume(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Application not found' });
    }

    try {
        const application = await Application.findById(req.params.id)
            .populate('job', 'postedBy')
            .select('+resumeStorageKey');
        if (!application) {
            return res.status(404).json({ message: 'Application not found' });
        }

        const userId = getUserId(req);
        const isApplicant = idsMatch(application.applicant, userId);
        let isEmployerOwner = false;
        if (!isApplicant && idsMatch(application.job?.postedBy, userId)) {
            const requester = await Staff.findById(userId).select('role');
            isEmployerOwner = requester?.role?.trim().toLowerCase() === Staff.ROLES.EMPLOYER;
        }
        if (!isApplicant && !isEmployerOwner) {
            return res.status(403).json({ message: 'You are not allowed to access this resume' });
        }

        const storageKey = application.resumeStorageKey;
        if (typeof storageKey !== 'string'
            || path.basename(storageKey) !== storageKey
            || !/^[0-9a-f-]+\.(pdf|docx)$/i.test(storageKey)) {
            return res.status(404).json({ message: 'Resume not found' });
        }

        const filePath = path.resolve(RESUME_UPLOAD_DIR, storageKey);
        if (path.dirname(filePath) !== RESUME_UPLOAD_DIR) {
            return res.status(404).json({ message: 'Resume not found' });
        }

        const extension = path.extname(storageKey).toLowerCase();
        const preview = req.query.preview === 'true';
        const sendFileError = (error) => {
            if (!error) {
                return;
            }
            if (res.headersSent) {
                return next(error);
            }
            if (error.code === 'ENOENT') {
                return res.status(404).json({ message: 'Resume not found' });
            }
            return next(error);
        };
        if (preview) {
            res.setHeader(
                'Content-Type',
                extension === '.pdf'
                    ? 'application/pdf'
                    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            );
            res.setHeader('Content-Disposition', `inline; filename="resume${extension}"`);
            return res.sendFile(filePath, sendFileError);
        }
        return res.download(filePath, `resume${extension}`, sendFileError);
    } catch (error) {
        return next(error);
    }
}

module.exports = { applyToJob, getMyApplications, withdrawApplication, downloadResume };
