const Job = require('../models/Job');
const JobReport = require('../models/JobReport');
const Organization = require('../models/Organization');
const {
    PUBLICATION_STATUSES,
    getPublicationStatus,
    getVerificationStatus,
    isPublicJob,
    toLegacyJobStatus
} = require('../utils/jobLifecycle');
const {
    buildDuplicateQuery,
    buildJobSearchFilter,
    getApplicationMethod,
    getJobSort,
    parseJobSearchQuery
} = require('../utils/jobDiscovery');
const { isHttpUrl, normalizeOptionalHttpUrl } = require('../utils/urlValidation');

const EMPLOYER_PUBLICATION_STATUSES = Object.freeze(['draft', 'pending', 'published', 'closed']);
const APPLICATION_METHODS = Object.freeze(['internal', 'external']);

function jobNotFound(res, next) {
    res.statusCode = 404;
    return next(new Error('Job not found'));
}

function forwardError(error, res, next) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
        res.statusCode = 400;
    } else if (error.code === 11000) {
        res.statusCode = 409;
    }
    return next(error);
}

function isValidJobId(id) {
    return /^[0-9a-fA-F]{24}$/.test(id);
}

function jobResponse(job) {
    const response = typeof job.toObject === 'function' ? job.toObject() : { ...job };
    return {
        ...response,
        openDate: response.openDate ?? null,
        deadline: response.deadline ?? null,
        isFeatured: response.isFeatured ?? false
    };
}

const JOB_EDITABLE_FIELDS = [
    'title',
    'company',
    'location',
    'country',
    'county',
    'city',
    'settlement',
    'description',
    'salary',
    'salaryMin',
    'salaryMax',
    'currency',
    'jobType',
    'employmentType',
    'workMode',
    'remoteEligibility',
    'experienceLevel',
    'educationLevel',
    'applicationDeadline',
    'category',
    'requirements',
    'skills',
    'applicationMethod',
    'sourceName',
    'externalId',
    'originalSourceUrl',
    'applicationUrl',
    'companyWebsite',
    'companyLinkedin',
    'companyInstagram',
    'companyTiktok',
    'applicationInstructions'
];

const COMPANY_URL_FIELDS = [
    'companyWebsite',
    'companyLinkedin',
    'companyInstagram',
    'companyTiktok'
];

function isAdmin(user) {
    return typeof user?.role === 'string' && user.role.trim().toLowerCase() === 'admin';
}

function pickJobFields(body, admin) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return {};
    }

    const fields = [...JOB_EDITABLE_FIELDS, 'publicationStatus'];
    if (admin) {
        fields.push('verificationStatus');
    }
    return Object.fromEntries(
        fields
            .filter((field) => Object.hasOwn(body, field))
            .map((field) => [field, body[field]])
    );
}

function normalizeCompanyFields(updates, body) {
    for (const field of COMPANY_URL_FIELDS) {
        if (!Object.hasOwn(body || {}, field)) {
            continue;
        }
        if (typeof body[field] !== 'string') {
            return `${field} must be a valid HTTP or HTTPS URL`;
        }

        const normalizedUrl = normalizeOptionalHttpUrl(body[field]);
        if (normalizedUrl === null || normalizedUrl.length > 2048) {
            return `${field} must be a valid HTTP or HTTPS URL`;
        }
        updates[field] = normalizedUrl;
    }

    if (Object.hasOwn(body || {}, 'applicationInstructions')) {
        if (
            typeof body.applicationInstructions !== 'string'
            || body.applicationInstructions.trim().length > 1500
        ) {
            return 'Application instructions must be 1500 characters or fewer';
        }
        updates.applicationInstructions = body.applicationInstructions.trim();
    }
    return null;
}

function getRequestedPublicationStatus(body) {
    if (Object.hasOwn(body || {}, 'publicationStatus')) {
        return body.publicationStatus;
    }
    if (Object.hasOwn(body || {}, 'status')) {
        return body.status === 'verified' ? 'published' : body.status;
    }
    return undefined;
}

function normalizeAdminModeration(body, updates) {
    if (body?.status === 'verified') {
        updates.publicationStatus = 'published';
        updates.verificationStatus = 'verified';
    } else if (body?.status === 'rejected') {
        updates.publicationStatus = 'rejected';
        updates.verificationStatus = 'rejected';
    }
}

function normalizeApplicationFields(updates, body, currentJob, creating) {
    const externalFields = ['sourceName', 'externalId', 'originalSourceUrl', 'applicationUrl'];
    const explicitlyManaged = creating
        || Object.hasOwn(body || {}, 'applicationMethod')
        || externalFields.some((field) => Object.hasOwn(body || {}, field));
    if (!explicitlyManaged) {
        return null;
    }

    const method = Object.hasOwn(updates, 'applicationMethod')
        ? updates.applicationMethod
        : currentJob?.applicationMethod || (currentJob?.applicationUrl ? 'external' : 'internal');
    if (!APPLICATION_METHODS.includes(method)) {
        return 'applicationMethod must be internal or external';
    }
    updates.applicationMethod = method;

    if (method === 'internal') {
        updates.sourceName = '';
        updates.externalId = '';
        updates.originalSourceUrl = '';
        updates.applicationUrl = '';
        return null;
    }

    const sourceName = updates.sourceName ?? currentJob?.sourceName;
    const applicationUrl = updates.applicationUrl ?? currentJob?.applicationUrl;
    const originalSourceUrl = updates.originalSourceUrl ?? currentJob?.originalSourceUrl;
    if (typeof sourceName !== 'string' || !sourceName.trim()) {
        return 'External jobs must identify their source';
    }
    if (!isHttpUrl(applicationUrl)) {
        return 'External jobs require a valid HTTP or HTTPS application URL';
    }
    if (originalSourceUrl && !isHttpUrl(originalSourceUrl)) {
        return 'Original source URL must use HTTP or HTTPS';
    }

    updates.sourceName = sourceName.trim();
    updates.applicationUrl = applicationUrl.trim();
    if (updates.externalId !== undefined) {
        const externalId = String(updates.externalId).trim();
        if (externalId) {
            updates.externalId = externalId;
        } else {
            delete updates.externalId;
        }
    }
    if (originalSourceUrl !== undefined) {
        updates.originalSourceUrl = originalSourceUrl;
    }
    return null;
}

function validateStructuredFields(updates, currentJob) {
    const salaryMin = updates.salaryMin ?? currentJob?.salaryMin;
    const salaryMax = updates.salaryMax ?? currentJob?.salaryMax;
    if (salaryMin != null && salaryMax != null && Number(salaryMax) < Number(salaryMin)) {
        return 'Maximum salary cannot be lower than minimum salary';
    }

    const workMode = updates.workMode || currentJob?.workMode;
    let remoteEligibility = Object.hasOwn(updates, 'remoteEligibility')
        ? updates.remoteEligibility
        : currentJob?.remoteEligibility;
    if (workMode === 'remote' && !remoteEligibility) {
        remoteEligibility = { scope: 'global' };
        updates.remoteEligibility = remoteEligibility;
    }
    if (
        workMode === 'remote'
        && remoteEligibility?.scope === 'countries'
        && !remoteEligibility.countries?.length
    ) {
        return 'List at least one eligible country for remote work';
    }
    if (
        workMode === 'remote'
        && remoteEligibility?.scope === 'regions'
        && !remoteEligibility.regions?.length
    ) {
        return 'List at least one eligible region for remote work';
    }
    return null;
}

async function expirePastDeadlineJobs(now) {
    await Job.updateMany(
        {
            applicationDeadline: { $lt: now },
            $or: [
                { publicationStatus: { $in: ['published', 'pending', 'draft'] } },
                {
                    publicationStatus: { $exists: false },
                    status: { $in: ['verified', 'pending', 'draft'] }
                }
            ]
        },
        { $set: { publicationStatus: 'expired', status: 'expired' } }
    );
}

async function getJobs(req, res, next) {
    let filters;
    try {
        filters = parseJobSearchQuery(req.query);
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }

    const now = new Date();
    try {
        await expirePastDeadlineJobs(now);
        const verifiedOrganizationIds = await Organization.distinct(
            '_id',
            { verificationStatus: 'verified' }
        );
        const filter = buildJobSearchFilter(filters, now, verifiedOrganizationIds);
        const offset = (filters.page - 1) * filters.limit;
        const total = await Job.countDocuments(filter);
        let jobs;
        if (filters.sort === 'deadline') {
            const deadlineFilter = { $and: [filter, { applicationDeadline: { $type: 'date' } }] };
            const noDeadlineFilter = { $and: [filter, { applicationDeadline: null }] };
            const deadlineCount = await Job.countDocuments(deadlineFilter);
            if (offset >= deadlineCount) {
                jobs = await queryJobs(
                    noDeadlineFilter,
                    { createdAt: -1, _id: -1 },
                    offset - deadlineCount,
                    filters.limit
                );
            } else {
                const deadlineLimit = Math.min(filters.limit, deadlineCount - offset);
                const deadlineJobs = await queryJobs(
                    deadlineFilter,
                    getJobSort(filters.sort),
                    offset,
                    deadlineLimit
                );
                const remaining = filters.limit - deadlineJobs.length;
                const noDeadlineJobs = remaining
                    ? await queryJobs(noDeadlineFilter, { createdAt: -1, _id: -1 }, 0, remaining)
                    : [];
                jobs = deadlineJobs.concat(noDeadlineJobs);
            }
        } else {
            jobs = await queryJobs(filter, getJobSort(filters.sort), offset, filters.limit);
        }

        return res.status(200).json({
            data: jobs.map(jobResponse),
            pagination: {
                page: filters.page,
                limit: filters.limit,
                total,
                totalPages: Math.ceil(total / filters.limit)
            }
        });
    } catch (error) {
        return next(error);
    }
}

function queryJobs(filter, sort, skip, limit) {
    return Job.find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .populate('organization', 'name verificationStatus');
}

async function getJobById(req, res, next) {
    if (!isValidJobId(req.params.id)) {
        return jobNotFound(res, next);
    }

    try {
        const job = await Job.findById(req.params.id).populate('organization', 'name verificationStatus');
        if (!job || !isPublicJob(job)) {
            return jobNotFound(res, next);
        }
        return res.status(200).json(jobResponse(job));
    } catch (error) {
        return forwardError(error, res, next);
    }
}

async function validateEmployerPublication(job, requestedStatus, actorId) {
    if (requestedStatus !== 'published') {
        return null;
    }

    const verificationStatus = getVerificationStatus(job);
    if (verificationStatus !== 'verified') {
        return 'This job must be verified before it can be published';
    }

    const organization = job.organization
        ? await Organization.findOne({ _id: job.organization, owner: actorId })
        : await Organization.findOne({ owner: actorId });
    if (!organization || organization.verificationStatus !== 'verified') {
        return 'The organization must be verified before this job can be published';
    }
    return null;
}

async function createJob(req, res, next) {
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const admin = isAdmin(req.user);
        const updates = pickJobFields(req.body, admin);
        const companyFieldsError = normalizeCompanyFields(updates, req.body);
        if (companyFieldsError) {
            return res.status(400).json({ message: companyFieldsError });
        }
        const applicationError = normalizeApplicationFields(updates, req.body, null, true);
        if (applicationError) {
            return res.status(400).json({ message: applicationError });
        }
        const structuredError = validateStructuredFields(updates, null);
        if (structuredError) {
            return res.status(400).json({ message: structuredError });
        }

        let publicationStatus = getRequestedPublicationStatus(req.body) || (admin ? 'pending' : 'draft');
        let verificationStatus = admin && updates.verificationStatus
            ? updates.verificationStatus
            : 'pending';

        if (admin) {
            normalizeAdminModeration(req.body, updates);
            publicationStatus = updates.publicationStatus || publicationStatus;
            verificationStatus = updates.verificationStatus || verificationStatus;
        }

        if (
            !PUBLICATION_STATUSES.includes(publicationStatus)
            || (!admin && !EMPLOYER_PUBLICATION_STATUSES.includes(publicationStatus))
        ) {
            return res.status(400).json({ message: 'Invalid job publication status' });
        }

        let organization;
        if (!admin) {
            organization = await Organization.findOne({ owner: actorId });
            if (!organization) {
                return res.status(409).json({ message: 'Create an organization profile before creating jobs' });
            }
            const publicationError = await validateEmployerPublication(
                { verificationStatus, organization: organization._id },
                publicationStatus,
                actorId
            );
            if (publicationError) {
                return res.status(409).json({ message: publicationError });
            }
        }

        const posting = {
            ...updates,
            publicationStatus,
            verificationStatus,
            status: toLegacyJobStatus(publicationStatus, verificationStatus),
            ...(organization ? { organization: organization._id } : {}),
            postedBy: actorId
        };
        const duplicateQuery = buildDuplicateQuery(posting);
        if (duplicateQuery && await Job.findOne(duplicateQuery)) {
            return res.status(409).json({ message: 'A similar active job posting already exists' });
        }

        const job = await Job.create(posting);
        return res.status(201).json(job);
    } catch (error) {
        return forwardError(error, res, next);
    }
}

async function updateJob(req, res, next) {
    if (!isValidJobId(req.params.id)) {
        return jobNotFound(res, next);
    }

    const admin = isAdmin(req.user);
    const updates = pickJobFields(req.body, admin);
    const requestedStatus = getRequestedPublicationStatus(req.body);
    if (requestedStatus !== undefined) {
        updates.publicationStatus = requestedStatus;
    }
    if (admin) {
        normalizeAdminModeration(req.body, updates);
    }
    if (!Object.keys(updates).length) {
        return res.status(400).json({ message: 'No valid job fields provided' });
    }
    if (
        updates.publicationStatus !== undefined
        && (
            !PUBLICATION_STATUSES.includes(updates.publicationStatus)
            || (!admin && !EMPLOYER_PUBLICATION_STATUSES.includes(updates.publicationStatus))
        )
    ) {
        return res.status(400).json({ message: 'Invalid job publication status' });
    }

    try {
        const filter = { _id: req.params.id };
        const actorId = req.user?.id || req.user?._id;
        if (!admin) {
            filter.postedBy = actorId;
        }

        const currentJob = await Job.findOne(filter);
        if (!currentJob) {
            return jobNotFound(res, next);
        }

        const companyFieldsError = normalizeCompanyFields(updates, req.body);
        if (companyFieldsError) {
            return res.status(400).json({ message: companyFieldsError });
        }
        const applicationError = normalizeApplicationFields(updates, req.body, currentJob, false);
        if (applicationError) {
            return res.status(400).json({ message: applicationError });
        }
        const structuredError = validateStructuredFields(updates, currentJob);
        if (structuredError) {
            return res.status(400).json({ message: structuredError });
        }

        const publicationStatus = updates.publicationStatus || getPublicationStatus(currentJob);
        let verificationStatus = updates.verificationStatus || getVerificationStatus(currentJob);

        if (!admin && updates.publicationStatus === 'published') {
            const publicationError = await validateEmployerPublication(
                currentJob,
                publicationStatus,
                actorId
            );
            if (publicationError) {
                return res.status(409).json({ message: publicationError });
            }
            if (!currentJob.organization) {
                const organization = await Organization.findOne({ owner: actorId });
                updates.organization = organization._id;
            }
        }

        if (admin && updates.verificationStatus) {
            verificationStatus = updates.verificationStatus;
        }
        if (updates.publicationStatus !== undefined || updates.verificationStatus !== undefined) {
            updates.status = toLegacyJobStatus(publicationStatus, verificationStatus);
        }

        const job = await Job.findOneAndUpdate(filter, updates, {
            returnDocument: 'after',
            runValidators: true
        });
        if (!job) {
            return jobNotFound(res, next);
        }
        return res.status(200).json(job);
    } catch (error) {
        return forwardError(error, res, next);
    }
}

async function reportJob(req, res, next) {
    if (!isValidJobId(req.params.id)) {
        return res.status(404).json({ message: 'Job not found' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : {};
    if (!JobReport.REASONS.includes(body.reason)) {
        return res.status(400).json({ message: 'Select a valid report reason' });
    }
    if (body.details !== undefined && (
        typeof body.details !== 'string' || body.details.length > 2000
    )) {
        return res.status(400).json({ message: 'Report details must be 2000 characters or fewer' });
    }

    try {
        const job = await Job.findById(req.params.id)
            .populate('organization', 'verificationStatus');
        if (!job || !isPublicJob(job)) {
            return res.status(404).json({ message: 'Job not found' });
        }

        const report = await JobReport.create({
            job: job._id,
            reporter: req.user?.id || req.user?._id,
            reason: body.reason,
            details: typeof body.details === 'string' ? body.details.trim() : ''
        });
        return res.status(201).json({
            message: 'Thank you. The vacancy report was submitted for review.',
            reportId: report._id
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: 'You have already reported this vacancy' });
        }
        return forwardError(error, res, next);
    }
}

async function deleteJob(req, res, next) {
    if (!isValidJobId(req.params.id)) {
        return jobNotFound(res, next);
    }

    try {
        const filter = { _id: req.params.id };
        if (!isAdmin(req.user)) {
            filter.postedBy = req.user?.id || req.user?._id;
        }

        const job = await Job.findOneAndDelete(filter);
        if (!job) {
            return jobNotFound(res, next);
        }
        return res.status(200).json({ message: 'Job removed' });
    } catch (error) {
        return forwardError(error, res, next);
    }
}

module.exports = {
    getJobs,
    getJobById,
    createJob,
    updateJob,
    reportJob,
    deleteJob
};
