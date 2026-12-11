const path = require('path');
const mongoose = require('mongoose');
const Application = require('../models/Application');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const { RESUME_UPLOAD_DIR, removeUploadedFile } = require('../middleware/resumeUpload');
const { isPublicJob } = require('../utils/jobLifecycle');
const { getApplicationMethod } = require('../utils/jobDiscovery');
const sendEmail = require('../utils/sendEmail');

const APPLICATION_STATUSES = Application.STATUSES;

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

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
    if (response.withdrawnAt) {
        response.status = 'withdrawn';
    }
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
            status: 'pending'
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
        return res.status(200).json(applications.map(applicationResponse));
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
                status: { $nin: ['hired', 'rejected'] },
                withdrawnAt: { $exists: false }
            },
            { $set: { withdrawnAt: new Date() } },
            { returnDocument: 'after', runValidators: true }
        );

        if (application) {
            return res.status(200).json(applicationResponse(application));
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

async function updateApplicationStatus(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Application not found' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : {};
    if (!APPLICATION_STATUSES.includes(body.status)) {
        return res.status(400).json({ message: 'Invalid application status' });
    }

    const updates = { status: body.status };
    if (Object.hasOwn(body, 'employerNote')) {
        if (typeof body.employerNote !== 'string') {
            return res.status(400).json({ message: 'Employer note must be a string' });
        }
        updates.employerNote = body.employerNote.trim();
        if (updates.employerNote.length > 500) {
            return res.status(400).json({ message: 'Employer note must be 500 characters or fewer' });
        }
    }

    try {
        const application = await Application.findById(req.params.id);
        if (!application) {
            return res.status(404).json({ message: 'Application not found' });
        }
        if (application.withdrawnAt) {
            return res.status(409).json({ message: 'This application has been withdrawn' });
        }

        const job = await Job.findOne({
            _id: application.job,
            postedBy: getUserId(req)
        });
        if (!job) {
            return res.status(403).json({ message: 'You are not allowed to update this application' });
        }

        const updatedApplication = await Application.findOneAndUpdate(
            { _id: req.params.id, job: job._id },
            { $set: updates },
            { returnDocument: 'after', runValidators: true }
        )
            .populate('applicant', 'name email')
            .populate('job', 'title company');

        if (!updatedApplication) {
            return res.status(404).json({ message: 'Application not found' });
        }

        const candidate = updatedApplication.applicant;
        const updatedJob = updatedApplication.job;
        if (candidate?.email) {
            const name = candidate.name || 'Candidate';
            const title = updatedJob?.title || 'your application';
            const company = updatedJob?.company || 'the employer';
            const note = updatedApplication.employerNote || '';
            const statusLabel = body.status.charAt(0).toUpperCase() + body.status.slice(1);
            const escapedNote = escapeHtml(note);
            const html = [
                `<p>Hello ${escapeHtml(name)},</p>`,
                `<p>Your application for <strong>${escapeHtml(title)}</strong> at <strong>${escapeHtml(company)}</strong> has been updated to <strong>${escapeHtml(statusLabel)}</strong>.</p>`,
                note ? `<p><strong>Employer note:</strong><br>${escapedNote.replace(/\r?\n/g, '<br>')}</p>` : '',
                '<p>Sign in to JobHire to view your application details.</p>'
            ].filter(Boolean).join('');
            const text = [
                `Hello ${name},`,
                `Your application for ${title} at ${company} has been updated to ${statusLabel}.`,
                note ? `Employer note: ${note}` : '',
                'Sign in to JobHire to view your application details.'
            ].filter(Boolean).join('\n\n');

            try {
                await sendEmail({
                    to: candidate.email,
                    subject: `Application update: ${title}`,
                    text,
                    html
                });
            } catch (emailError) {
                const errorCode = typeof emailError?.code === 'string'
                    ? emailError.code
                    : 'UNKNOWN';
                console.error(`[Application] Candidate status notification failed (${errorCode}).`);
            }
        }

        return res.status(200).json(updatedApplication);
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    applyToJob,
    getMyApplications,
    withdrawApplication,
    downloadResume,
    updateApplicationStatus
};
