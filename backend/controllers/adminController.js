const mongoose = require('mongoose');
const Application = require('../models/Application');
const AuditLog = require('../models/AuditLog');
const Job = require('../models/Job');
const JobReport = require('../models/JobReport');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');

const ORGANIZATION_STATUSES = ['pending', 'verified', 'rejected', 'suspended'];
const JOB_STATUSES = ['draft', 'pending', 'published', 'closed', 'expired', 'rejected'];
const REPORT_STATUSES = ['reviewed', 'dismissed', 'actioned'];

function getActorId(req) {
    return req.user?._id || req.user?.id;
}

function isValidId(value) {
    return mongoose.isValidObjectId(value);
}

function readReason(body) {
    if (body?.reason === undefined && body?.notes === undefined) {
        return '';
    }
    const reason = body.reason ?? body.notes;
    if (typeof reason !== 'string' || reason.trim().length > 2000) {
        return null;
    }
    return reason.trim();
}

function withSort(query, sort) {
    return query && typeof query.sort === 'function' ? query.sort(sort) : query;
}

async function writeAudit(req, action, targetType, targetId, reason) {
    return AuditLog.create({
        actor: getActorId(req),
        action,
        targetType,
        targetId,
        reason
    });
}

function statusFilter(query, allowed, defaultStatus) {
    const status = typeof query.status === 'string' ? query.status : defaultStatus;
    return status === 'all' || allowed.includes(status) ? status : null;
}

async function getStats(req, res, next) {
    try {
        const [
            totalUsers,
            jobSeekers,
            employers,
            verifiedOrganizations,
            pendingOrganizations,
            publishedJobs,
            pendingJobs,
            expiredJobs,
            internalJobs,
            externalJobs,
            totalApplications,
            openReports
        ] = await Promise.all([
            Staff.countDocuments({}),
            Staff.countDocuments({ role: { $in: ['jobseeker', 'student'] } }),
            Staff.countDocuments({ role: 'employer' }),
            Organization.countDocuments({ verificationStatus: 'verified' }),
            Organization.countDocuments({ verificationStatus: 'pending' }),
            Job.countDocuments({
                $or: [
                    { publicationStatus: 'published' },
                    { publicationStatus: { $exists: false }, status: 'verified' }
                ]
            }),
            Job.countDocuments({
                $or: [
                    { publicationStatus: 'pending' },
                    { publicationStatus: { $exists: false }, status: 'pending' }
                ]
            }),
            Job.countDocuments({
                $or: [
                    { publicationStatus: 'expired' },
                    { publicationStatus: { $exists: false }, status: 'expired' }
                ]
            }),
            Job.countDocuments({
                $or: [
                    { applicationMethod: 'internal' },
                    {
                        applicationMethod: { $exists: false },
                        $or: [{ applicationUrl: { $exists: false } }, { applicationUrl: null }, { applicationUrl: '' }]
                    }
                ]
            }),
            Job.countDocuments({
                $or: [
                    { applicationMethod: 'external' },
                    { applicationMethod: { $exists: false }, applicationUrl: { $nin: [null, ''] } }
                ]
            }),
            Application.countDocuments({}),
            JobReport.countDocuments({ status: 'pending' })
        ]);
        return res.status(200).json({
            totalUsers,
            jobSeekers,
            employers,
            verifiedOrganizations,
            pendingOrganizations,
            publishedJobs,
            pendingJobs,
            expiredJobs,
            internalJobs,
            externalJobs,
            totalApplications,
            openReports
        });
    } catch (error) {
        return next(error);
    }
}

async function listOrganizations(req, res, next) {
    const status = statusFilter(req.query, ORGANIZATION_STATUSES, 'pending');
    if (!status) {
        return res.status(400).json({ message: 'Invalid organization status filter' });
    }
    try {
        const filter = status === 'all' ? {} : { verificationStatus: status };
        const organizations = await withSort(
            Organization.find(filter).populate('owner', 'name displayName email role'),
            { createdAt: -1 }
        );
        return res.status(200).json(organizations);
    } catch (error) {
        return next(error);
    }
}

async function verifyOrganization(req, res, next) {
    if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Organization not found' });
    }
    const status = req.body?.status;
    if (!['verified', 'rejected', 'suspended'].includes(status)) {
        return res.status(400).json({ message: 'Status must be verified, rejected, or suspended' });
    }
    const reason = readReason(req.body);
    if (reason === null) {
        return res.status(400).json({ message: 'Reason must be 2000 characters or fewer' });
    }
    if ((status === 'rejected' || status === 'suspended') && !reason) {
        return res.status(400).json({ message: 'A reason is required to reject or suspend an organization' });
    }
    try {
        const organization = await Organization.findByIdAndUpdate(
            req.params.id,
            { $set: { verificationStatus: status } },
            { returnDocument: 'after', runValidators: true }
        );
        if (!organization) {
            return res.status(404).json({ message: 'Organization not found' });
        }
        await writeAudit(
            req,
            status === 'verified'
                ? 'VERIFY_ORGANIZATION'
                : status === 'suspended'
                    ? 'SUSPEND_ORGANIZATION'
                    : 'REJECT_ORGANIZATION',
            'Organization',
            organization._id,
            reason
        );
        return res.status(200).json(organization);
    } catch (error) {
        return next(error);
    }
}

async function listJobs(req, res, next) {
    const status = statusFilter(req.query, JOB_STATUSES, 'pending');
    if (!status) {
        return res.status(400).json({ message: 'Invalid job status filter' });
    }
    try {
        let filter = {};
        if (status === 'pending') {
            filter = {
                $or: [
                    { publicationStatus: 'pending' },
                    { publicationStatus: { $exists: false }, status: 'pending' }
                ]
            };
        } else if (status === 'published') {
            filter = {
                $or: [
                    { publicationStatus: 'published' },
                    { publicationStatus: { $exists: false }, status: 'verified' }
                ]
            };
        } else if (status !== 'all') {
            filter = {
                $or: [
                    { publicationStatus: status },
                    {
                        publicationStatus: { $exists: false },
                        status: status === 'published' ? 'verified' : status
                    }
                ]
            };
        }
        const jobs = await withSort(
            Job.find(filter).populate('organization', 'name verificationStatus').populate('postedBy', 'name email'),
            { createdAt: -1 }
        );
        return res.status(200).json(jobs);
    } catch (error) {
        return next(error);
    }
}

async function moderateJob(req, res, next) {
    if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Job not found' });
    }
    const action = req.body?.action;
    const reason = readReason(req.body);
    if (!['approve', 'reject', 'close'].includes(action)) {
        return res.status(400).json({ message: 'Action must be approve, reject, or close' });
    }
    if (reason === null) {
        return res.status(400).json({ message: 'Moderation notes must be 2000 characters or fewer' });
    }
    if (action === 'reject' && !reason) {
        return res.status(400).json({ message: 'A reason is required to reject a vacancy' });
    }

    const updates = action === 'approve'
        ? { publicationStatus: 'published', verificationStatus: 'verified', status: 'verified' }
        : action === 'reject'
            ? { publicationStatus: 'rejected', verificationStatus: 'rejected', status: 'rejected' }
            : { publicationStatus: 'closed', status: 'closed' };
    const auditAction = {
        approve: 'APPROVE_JOB',
        reject: 'REJECT_JOB',
        close: 'CLOSE_JOB'
    }[action];

    try {
        const job = await Job.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { returnDocument: 'after', runValidators: true }
        );
        if (!job) {
            return res.status(404).json({ message: 'Job not found' });
        }
        await writeAudit(req, auditAction, 'Job', job._id, reason);
        return res.status(200).json(job);
    } catch (error) {
        return next(error);
    }
}

async function listUsers(req, res, next) {
    try {
        const users = await withSort(
            Staff.find({}, 'name displayName email role accountStatus createdAt'),
            { createdAt: -1 }
        );
        return res.status(200).json(users);
    } catch (error) {
        return next(error);
    }
}

async function updateUserStatus(req, res, next) {
    if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'User not found' });
    }
    const accountStatus = req.body?.accountStatus;
    if (!['active', 'suspended'].includes(accountStatus)) {
        return res.status(400).json({ message: 'Account status must be active or suspended' });
    }
    if (accountStatus === 'suspended' && String(req.params.id) === String(getActorId(req))) {
        return res.status(400).json({ message: 'You cannot suspend your own account' });
    }
    const reason = readReason(req.body);
    if (reason === null) {
        return res.status(400).json({ message: 'Reason must be 2000 characters or fewer' });
    }
    if (accountStatus === 'suspended' && !reason) {
        return res.status(400).json({ message: 'A reason is required to suspend an account' });
    }
    try {
        const user = await Staff.findByIdAndUpdate(
            req.params.id,
            { $set: { accountStatus } },
            { returnDocument: 'after', runValidators: true }
        ).select('name displayName email role accountStatus createdAt');
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        await writeAudit(
            req,
            accountStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
            'User',
            user._id,
            reason
        );
        return res.status(200).json(user);
    } catch (error) {
        return next(error);
    }
}

async function listReports(req, res, next) {
    const statuses = ['pending', ...REPORT_STATUSES];
    const status = statusFilter(req.query, statuses, 'pending');
    if (!status) {
        return res.status(400).json({ message: 'Invalid report status filter' });
    }
    try {
        const filter = status === 'all' ? {} : { status };
        const reports = await withSort(
            JobReport.find(filter)
                .populate('job', 'title company location publicationStatus status')
                .populate('reporter', 'name displayName email role'),
            { createdAt: -1 }
        );
        return res.status(200).json(reports);
    } catch (error) {
        return next(error);
    }
}

async function resolveReport(req, res, next) {
    if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Report not found' });
    }
    const status = req.body?.status;
    if (!REPORT_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'Status must be reviewed, dismissed, or actioned' });
    }
    const reason = readReason(req.body);
    if (reason === null) {
        return res.status(400).json({ message: 'Resolution notes must be 2000 characters or fewer' });
    }
    try {
        const report = await JobReport.findByIdAndUpdate(
            req.params.id,
            { $set: { status, reviewNotes: reason } },
            { returnDocument: 'after', runValidators: true }
        );
        if (!report) {
            return res.status(404).json({ message: 'Report not found' });
        }
        await writeAudit(req, 'RESOLVE_REPORT', 'Report', report._id, reason);
        return res.status(200).json(report);
    } catch (error) {
        return next(error);
    }
}

async function listAuditLogs(req, res, next) {
    try {
        const logs = await withSort(
            AuditLog.find({}).populate('actor', 'name displayName email role'),
            { createdAt: -1, _id: -1 }
        );
        return res.status(200).json(logs);
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    getStats,
    listOrganizations,
    verifyOrganization,
    listJobs,
    moderateJob,
    listUsers,
    updateUserStatus,
    listReports,
    resolveReport,
    listAuditLogs
};
