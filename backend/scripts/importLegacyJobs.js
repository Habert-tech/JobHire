const crypto = require('crypto');
const mongoose = require('mongoose');
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const Job = require('../models/Job');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const {
    EMPLOYMENT_TYPES,
    EMPLOYMENT_TYPE_LABELS,
    getEmploymentTypeForJob
} = require('../utils/jobEmploymentTypes');
const { isHttpUrl } = require('../utils/urlValidation');

const TARGET_DATABASE_NAME = 'jobhire';
const FORBIDDEN_DATABASE_NAMES = new Set(['job_posted', 'jobs_posted', 'sample_mflix']);
const SOURCE_DATABASES = ['job_posted', 'jobs_posted'];
const IMPORT_CUTOFF = new Date('2026-11-25T00:00:00.000Z');
const LEGACY_ORGANIZATION_NAME = 'Legacy Imported Jobs';
const LEGACY_ORGANIZATION_ID = new mongoose.Types.ObjectId('66f800000000000000000001');
const LEGACY_ORGANIZATION_CREATED_AT = new Date('2026-11-25T00:00:00.000Z');
const PUBLICATION_STATUSES = ['draft', 'pending', 'published', 'closed', 'expired', 'rejected'];
const VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'];
const LEGACY_STATUSES = ['draft', 'pending', 'verified', 'expired', 'closed', 'rejected'];
const EMPLOYMENT_TYPE_ALIASES = Object.freeze({
    'full-time': 'full-time',
    fulltime: 'full-time',
    permanent: 'full-time',
    'permanent-full-time': 'full-time',
    'part-time': 'part-time',
    parttime: 'part-time',
    contract: 'contract',
    contractor: 'contract',
    contractual: 'contract',
    'contract-based': 'contract',
    'fixed-term': 'contract',
    'fixed-term-contract': 'contract',
    intern: 'internship',
    internship: 'internship',
    apprentice: 'internship',
    apprenticeship: 'internship',
    freelance: 'freelance',
    freelancer: 'freelance',
    'self-employed': 'freelance',
    remote: 'freelance',
    volunteer: 'volunteer',
    voluntary: 'volunteer',
    temporary: 'temporary',
    temp: 'temporary',
    'temporary-work': 'temporary',
    seasonal: 'temporary'
});
const EXPERIENCE_LABELS = Object.freeze({
    'any experience level': 'any',
    'any level': 'any',
    'no experience': 'entry',
    '0-1 years': 'entry',
    '0-2 years': 'entry',
    'entry level': 'entry',
    'entry level 0-2 years': 'entry',
    '1-3 years': 'junior',
    '3-5 years': 'mid',
    '5-10 years': 'senior',
    '5+ years': 'senior',
    '7+ years': 'lead',
    '10+ years': 'executive'
});
const EDUCATION_LABELS = Object.freeze({
    'no specific education requirement': 'any',
    'no formal education required': 'none',
    'primary education': 'primary',
    'primary school': 'primary',
    'high school': 'secondary',
    'high school diploma': 'secondary',
    'certificate or equivalent': 'certificate',
    'bachelors degree': 'bachelors',
    'bachelors degree or equivalent': 'bachelors',
    'masters degree': 'masters',
    'masters degree or equivalent': 'masters',
    phd: 'doctorate',
    'doctorate degree': 'doctorate',
    'doctorate phd': 'doctorate'
});
const FINGERPRINT_IGNORED_FIELDS = new Set([
    '_id',
    '__v',
    'updatedAt',
    'organization',
    'postedBy',
    'sourceName',
    'externalId'
]);

function assertTargetDatabaseName(databaseName) {
    if (FORBIDDEN_DATABASE_NAMES.has(databaseName)) {
        throw new Error(`Refusing to use forbidden database "${databaseName}".`);
    }
    if (databaseName !== TARGET_DATABASE_NAME) {
        throw new Error(`MONGO_URI must target the "${TARGET_DATABASE_NAME}" database.`);
    }
}

function assertMongoUriTarget(uri) {
    let parsedUri;
    try {
        parsedUri = new URL(uri);
    } catch {
        throw new Error('MONGO_URI must be a valid MongoDB connection URI.');
    }

    if (parsedUri.protocol !== 'mongodb:' && parsedUri.protocol !== 'mongodb+srv:') {
        throw new Error('MONGO_URI must use mongodb:// or mongodb+srv://.');
    }

    let pathDatabaseName;
    try {
        pathDatabaseName = decodeURIComponent(
            parsedUri.pathname.replace(/^\/+/, '').split('/')[0] || ''
        );
    } catch {
        throw new Error('MONGO_URI contains an invalid database name.');
    }

    const queryDatabaseName = parsedUri.searchParams.get('dbName');
    const configuredNames = [pathDatabaseName, queryDatabaseName].filter(Boolean);
    if (configuredNames.length === 0) {
        throw new Error('MONGO_URI must specify the jobhire database.');
    }
    for (const databaseName of configuredNames) {
        assertTargetDatabaseName(databaseName);
    }
}

function asText(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asDate(value, label, sourceId) {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid ${label} on legacy job ${sourceId}.`);
    }
    return parsed;
}

function asNonNegativeNumber(value, label, sourceId) {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    const parsed = typeof value === 'string'
        ? Number(value.replace(/,/g, '').trim())
        : Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid ${label} on legacy job ${sourceId}.`);
    }
    return parsed;
}

function asBoolean(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    return ['true', '1', 'yes'].includes(String(value || '').trim().toLowerCase());
}

function normalizeEmploymentType(source) {
    const rawType = [
        ['employmentType', source.employmentType],
        ['employment_type', source.employment_type],
        ['jobType', source.jobType],
        ['job_type', source.job_type],
        ['type', source.type]
    ].find(([, value]) => value !== undefined && value !== null && String(value).trim());

    if (!rawType) {
        const inferredType = getEmploymentTypeForJob(source);
        if (EMPLOYMENT_TYPES.includes(inferredType)) {
            return inferredType;
        }
        throw new Error(`Could not infer an employment type for legacy job ${String(source._id)}.`);
    }

    const [field, rawTypeValue] = rawType;
    const rawValue = String(rawTypeValue).trim();
    const normalized = rawValue
        .toLowerCase()
        .replace(/[–—]/g, '-')
        .replace(/[_\s]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    const employmentType = Object.hasOwn(EMPLOYMENT_TYPE_ALIASES, normalized)
        ? EMPLOYMENT_TYPE_ALIASES[normalized]
        : undefined;
    if (employmentType) {
        return employmentType;
    }

    throw new Error(
        `Unsupported employment type "${rawValue}" in ${field} on legacy job ${String(source._id)}.`
    );
}

function normalizeWorkMode(source, location) {
    const value = asText(source.workMode)?.toLowerCase();
    if (Job.WORK_MODES.includes(value)) {
        return value;
    }
    if (/\bremote\b/i.test(location)) {
        return 'remote';
    }
    if (/\bhybrid\b/i.test(location)) {
        return 'hybrid';
    }
    if (/\bon[\s-]?site\b/i.test(location)) {
        return 'on-site';
    }
    return undefined;
}

function normalizeVisibility(source) {
    const sourceStatus = asText(source.status)?.toLowerCase();
    const sourcePublicationStatus = asText(source.publicationStatus)?.toLowerCase();
    const sourceVerificationStatus = asText(source.verificationStatus)?.toLowerCase();

    let publicationStatus = PUBLICATION_STATUSES.includes(sourcePublicationStatus)
        ? sourcePublicationStatus
        : PUBLICATION_STATUSES.includes(sourceStatus)
            ? sourceStatus
            : sourceStatus === 'verified' || !sourceStatus
                ? 'published'
                : 'pending';

    let verificationStatus = VERIFICATION_STATUSES.includes(sourceVerificationStatus)
        ? sourceVerificationStatus
        : sourceStatus === 'rejected'
            ? 'rejected'
            : sourceStatus === 'pending' || sourceStatus === 'draft'
                ? 'pending'
                : 'verified';

    if (!LEGACY_STATUSES.includes(sourceStatus) && !sourcePublicationStatus) {
        publicationStatus = 'published';
        verificationStatus = 'verified';
    }

    const status = publicationStatus === 'published'
        ? verificationStatus === 'verified' ? 'verified' : 'pending'
        : publicationStatus;

    return { status, publicationStatus, verificationStatus };
}

function normalizeList(value) {
    if (Array.isArray(value)) {
        return value.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean);
    }
    if (typeof value === 'string') {
        return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    }
    return undefined;
}

function normalizeRequirementToken(value) {
    if (typeof value !== 'string') return '';
    return value.trim()
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[–—]/g, '-')
        .replace(/[^a-z0-9+ -]/g, ' ')
        .replace(/[_\s]+/g, ' ')
        .trim();
}

function normalizeExperienceLevel(value) {
    const token = normalizeRequirementToken(value);
    if (Job.EXPERIENCE_LEVELS.includes(token)) return token;
    return EXPERIENCE_LABELS[token];
}

function normalizeEducationLevel(value) {
    const token = normalizeRequirementToken(value);
    if (Job.EDUCATION_LEVELS.includes(token)) return token;
    return EDUCATION_LABELS[token];
}

function parseSalaryAmount(value) {
    if (typeof value === 'number') {
        return Number.isFinite(value) && value >= 0 ? value : undefined;
    }
    if (typeof value !== 'string') return undefined;
    const match = value.match(/([\d,]+(?:\.\d+)?)\s*(k)?\b/i);
    if (!match) return undefined;
    const amount = Number(match[1].replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount < 0) return undefined;
    return match[2] ? amount * 1000 : amount;
}

function getExplicitUsdSalaryFloor(job) {
    const currency = asText(job.currency)?.toUpperCase();
    const salaryText = asText(job.salary);
    const hasUsdText = /\bUSD\b/i.test(salaryText || '');
    if ((currency && currency !== 'USD') || (currency !== 'USD' && !hasUsdText)) {
        return undefined;
    }

    const salaryFloor = parseSalaryAmount(job.salaryMin);
    if (salaryFloor !== undefined) return salaryFloor;
    if (salaryText) {
        const parsedTextAmount = parseSalaryAmount(salaryText);
        if (parsedTextAmount !== undefined) return parsedTextAmount;
    }
    return parseSalaryAmount(job.salaryMax);
}

function getExperienceFromSalary(amount) {
    if (amount < 800) return 'entry';
    if (amount <= 1500) return 'junior';
    if (amount <= 3000) return 'mid';
    if (amount <= 5500) return 'senior';
    return 'executive';
}

function getExplicitTitleExperience(title, employmentType) {
    const token = normalizeRequirementToken(title);
    if (employmentType === 'internship' || employmentType === 'volunteer'
        || /\b(intern|volunteer)\b/.test(token)) {
        return 'entry';
    }
    if (/\b(research scientist|director|head of|vp|vice president|chief)\b/.test(token)) {
        return 'executive';
    }
    if (/\bsenior\b/.test(token)) return 'senior';
    if (/\b(lead|manager|architect)\b/.test(token)) return 'lead';
    if (/\bjunior\b/.test(token)) return 'junior';
    return undefined;
}

function getRoleDefaultExperience(title) {
    const token = normalizeRequirementToken(title);
    if (/\b(entry|support|assistant|trainee|driver|worker)\b/.test(token)) {
        return 'entry';
    }
    if (/\b(technician|coordinator|officer|nurse|teacher|educator|administrator)\b/.test(token)) {
        return 'junior';
    }
    if (/\b(engineer|developer|analyst|accountant|specialist|auditor|scientist|technologist)\b/.test(token)) {
        return 'mid';
    }
    return undefined;
}

function inferRequirementLevels(job) {
    const employmentType = EMPLOYMENT_TYPES.includes(job.employmentType)
        ? job.employmentType
        : normalizeEmploymentType(job);
    const title = asText(job.title) || '';
    const explicitTitleExperience = getExplicitTitleExperience(title, employmentType);
    const usdSalaryFloor = getExplicitUsdSalaryFloor(job);
    const existingExperience = normalizeExperienceLevel(job.experienceLevel ?? job.experience);
    let experienceLevel;

    if (explicitTitleExperience) {
        experienceLevel = explicitTitleExperience;
    } else if (usdSalaryFloor !== undefined) {
        experienceLevel = getExperienceFromSalary(usdSalaryFloor);
    } else {
        const roleDefault = getRoleDefaultExperience(title);
        if (roleDefault) {
            experienceLevel = roleDefault;
        } else if (existingExperience) {
            experienceLevel = existingExperience;
        } else {
            experienceLevel = 'any';
        }
    }

    const titleToken = normalizeRequirementToken(title);
    const existingEducation = normalizeEducationLevel(job.educationLevel ?? job.education);
    let educationLevel;

    if (/\bvolunteer\b/.test(titleToken) || employmentType === 'volunteer') {
        educationLevel = /\bliteracy\b/.test(titleToken) ? 'none' : 'any';
    } else if (/\bdriver\b/.test(titleToken)) {
        educationLevel = 'primary';
    } else if (/\bsecondary school teacher\b/.test(titleToken)) {
        educationLevel = 'secondary';
    } else {
        const educationByExperience = {
            any: 'any',
            entry: 'certificate',
            junior: 'diploma',
            mid: 'bachelors',
            senior: 'masters',
            lead: 'masters',
            executive: 'doctorate'
        };
        educationLevel = experienceLevel === 'any'
            ? existingEducation || 'any'
            : educationByExperience[experienceLevel];
    }

    return { experienceLevel, educationLevel };
}

function mapLegacyJob(sourceDatabaseName, source, organizationId, postedById) {
    const sourceId = String(source._id);
    const createdAt = asDate(source.createdAt, 'createdAt', sourceId)
        || asDate(source.postedAt, 'postedAt', sourceId);
    if (!createdAt) {
        return null;
    }
    if (createdAt >= IMPORT_CUTOFF) {
        return null;
    }

    const title = asText(source.title);
    const company = asText(source.company);
    const location = asText(source.location);
    const description = asText(source.description);
    if (!title || !company || !location || !description) {
        throw new Error(
            `Legacy job ${sourceDatabaseName}.${sourceId} is missing title, company, location, or description.`
        );
    }

    const employmentType = normalizeEmploymentType(source);
    const jobType = EMPLOYMENT_TYPE_LABELS[employmentType];
    const workMode = normalizeWorkMode(source, location);
    const remoteEligibility = workMode === 'remote' ? { scope: 'global' } : undefined;
    const salaryMin = asNonNegativeNumber(source.salaryMin, 'salaryMin', sourceId);
    const salaryMax = asNonNegativeNumber(source.salaryMax, 'salaryMax', sourceId);
    if (salaryMin !== undefined && salaryMax !== undefined && salaryMax < salaryMin) {
        throw new Error(`salaryMax is lower than salaryMin on legacy job ${sourceId}.`);
    }

    const applicationUrl = asText(source.applicationUrl);
    const applicationMethod = applicationUrl && isHttpUrl(applicationUrl)
        ? 'external'
        : 'internal';
    const originalSourceUrl = asText(source.originalSourceUrl);
    const visibility = normalizeVisibility(source);
    const payload = {
        title,
        company,
        location,
        description,
        organization: organizationId,
        postedBy: postedById,
        employmentType,
        jobType,
        status: visibility.status,
        publicationStatus: visibility.publicationStatus,
        verificationStatus: visibility.verificationStatus,
        applicationMethod,
        sourceName: sourceDatabaseName,
        externalId: sourceId,
        isFeatured: asBoolean(source.isFeatured ?? source.featured),
        createdAt,
        updatedAt: asDate(source.updatedAt, 'updatedAt', sourceId) || createdAt,
        openDate: asDate(source.openDate, 'openDate', sourceId) || createdAt
    };

    if (salaryMin !== undefined) payload.salaryMin = salaryMin;
    if (salaryMax !== undefined) payload.salaryMax = salaryMax;
    if (asText(source.salary)) payload.salary = asText(source.salary);
    if (typeof source.currency === 'string' && /^[A-Za-z]{3}$/.test(source.currency.trim())) {
        payload.currency = source.currency.trim().toUpperCase();
    }
    if (workMode) payload.workMode = workMode;
    if (remoteEligibility) payload.remoteEligibility = remoteEligibility;
    if (applicationUrl && isHttpUrl(applicationUrl)) payload.applicationUrl = applicationUrl;
    if (originalSourceUrl && isHttpUrl(originalSourceUrl)) payload.originalSourceUrl = originalSourceUrl;

    for (const field of ['country', 'county', 'city', 'settlement', 'category']) {
        const value = asText(source[field]);
        if (value) payload[field] = value;
    }

    const deadline = asDate(source.deadline, 'deadline', sourceId);
    const applicationDeadline = asDate(
        source.applicationDeadline,
        'applicationDeadline',
        sourceId
    ) || deadline;
    if (deadline) payload.deadline = deadline;
    if (applicationDeadline) payload.applicationDeadline = applicationDeadline;

    const requirements = normalizeList(source.requirements);
    const skills = normalizeList(source.skills)?.filter((skill) => skill.length <= 80);
    if (requirements) payload.requirements = requirements;
    if (skills) payload.skills = skills;

    Object.assign(payload, inferRequirementLevels({ ...source, ...payload }));

    return payload;
}

function canonicalize(value) {
    if (value instanceof Date) return value.toISOString();
    if (value instanceof mongoose.Types.ObjectId) return value.toHexString();
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((result, key) => {
            result[key] = canonicalize(value[key]);
            return result;
        }, {});
    }
    return value;
}

function getJobFingerprint(job) {
    const fields = Object.keys(job)
        .filter((field) => !FINGERPRINT_IGNORED_FIELDS.has(field))
        .reduce((result, field) => {
            result[field] = job[field];
            return result;
        }, {});
    return JSON.stringify(canonicalize(fields));
}

function getStableJobId(sourceDatabaseName, sourceId) {
    const key = `${sourceDatabaseName}:${sourceId}`;
    const digest = crypto.createHash('sha256').update(key).digest('hex');
    return new mongoose.Types.ObjectId(digest.slice(0, 24));
}

async function readLegacyJobs(sourceDatabaseName) {
    const sourceConnection = mongoose.connection.useDb(sourceDatabaseName, { useCache: true });
    const collections = await sourceConnection.db
        .listCollections({}, { nameOnly: true })
        .toArray();
    if (!collections.some((collection) => collection.name === 'jobs')) {
        throw new Error(`The read-only source database "${sourceDatabaseName}" has no jobs collection.`);
    }
    return sourceConnection.db.collection('jobs')
        .find({})
        .sort({ _id: 1 })
        .toArray();
}

async function prepareLegacyOrganization() {
    const existing = await Organization.findOne({ name: LEGACY_ORGANIZATION_NAME }).lean();
    if (existing) {
        if (existing.verificationStatus !== 'verified') {
            throw new Error(`"${LEGACY_ORGANIZATION_NAME}" must be verified before importing public jobs.`);
        }
        return { document: existing, isNew: false };
    }

    const fixedIdConflict = await Organization.findById(LEGACY_ORGANIZATION_ID).lean();
    if (fixedIdConflict) {
        throw new Error('The reserved Legacy Imported Jobs organization ID is already in use.');
    }

    const staff = await Staff.find({}, { _id: 1, email: 1, role: 1 }).lean();
    const owners = await Organization.distinct('owner');
    const ownerIds = new Set(owners.map(String));
    const owner = staff.find((member) => (
        member.role === 'admin' && !ownerIds.has(String(member._id))
    )) || staff.find((member) => !ownerIds.has(String(member._id)));
    if (!owner) {
        throw new Error('No unassigned Staff account is available to own the legacy import organization.');
    }

    const document = new Organization({
        _id: LEGACY_ORGANIZATION_ID,
        owner: owner._id,
        name: LEGACY_ORGANIZATION_NAME,
        type: 'recruitment agency',
        description: 'A grouping organization for legacy job listings imported from the read-only legacy databases.',
        country: 'Kenya',
        location: 'East Africa',
        industry: 'Legacy Job Listings',
        verificationStatus: 'verified',
        createdAt: LEGACY_ORGANIZATION_CREATED_AT,
        updatedAt: LEGACY_ORGANIZATION_CREATED_AT
    });
    await document.validate();
    return { document, isNew: true };
}

async function persistJobs(jobs) {
    const counts = { inserted: 0, updated: 0, unchanged: 0 };
    for (const job of jobs) {
        const document = new Job(job);
        await document.validate();
        const values = document.toObject({ depopulate: true, versionKey: false });
        const id = values._id;
        delete values._id;

        const result = await Job.updateOne({ _id: id }, { $set: values }, {
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
            timestamps: false
        });

        if (result.upsertedCount > 0) {
            counts.inserted += result.upsertedCount;
        } else if (result.modifiedCount > 0) {
            counts.updated += result.modifiedCount;
        } else {
            counts.unchanged += 1;
        }
    }
    return counts;
}

async function getRequirementCounts() {
    const counts = {};
    for (const [field, enumValues] of [
        ['experienceLevel', Job.EXPERIENCE_LEVELS],
        ['educationLevel', Job.EDUCATION_LEVELS]
    ]) {
        const rows = await Job.aggregate([
            { $group: { _id: `$${field}`, count: { $sum: 1 } } }
        ]);
        const valueCounts = new Map(rows.map((row) => [row._id ?? '(missing)', row.count]));
        counts[field] = {
            values: Object.fromEntries(enumValues.map((value) => [value, valueCounts.get(value) || 0])),
            missing: valueCounts.get('(missing)') || 0
        };
    }
    return counts;
}

function assertEveryRequirementEnumHasJobs(counts) {
    for (const [field, enumValues] of [
        ['experienceLevel', Job.EXPERIENCE_LEVELS],
        ['educationLevel', Job.EDUCATION_LEVELS]
    ]) {
        const missingValues = enumValues.filter((value) => counts[field].values[value] === 0);
        if (missingValues.length > 0) {
            throw new Error(
                `No job documents represent ${field} enum values: ${missingValues.join(', ')}.`
            );
        }
    }
}

function printRequirementCounts(before, after) {
    console.log('Requirement counts (before | after):');
    console.log('field | enum value | before | after');
    for (const [field, enumValues] of [
        ['experienceLevel', Job.EXPERIENCE_LEVELS],
        ['educationLevel', Job.EDUCATION_LEVELS]
    ]) {
        for (const value of enumValues) {
            console.log(
                `${field} | ${value} | ${before[field].values[value]} | ${after[field].values[value]}`
            );
        }
        console.log(
            `${field} | (missing) | ${before[field].missing} | ${after[field].missing}`
        );
    }
}

async function backfillExistingRequirements() {
    const jobs = await Job.find({}).lean();
    const changes = [];

    for (const job of jobs) {
        const requirements = inferRequirementLevels(job);
        const document = new Job({ ...job, ...requirements });
        await document.validate();

        if (job.experienceLevel !== requirements.experienceLevel
            || job.educationLevel !== requirements.educationLevel) {
            changes.push({ _id: job._id, ...requirements });
        }
    }

    let updated = 0;
    for (const change of changes) {
        const result = await Job.updateOne(
            { _id: change._id },
            { $set: {
                experienceLevel: change.experienceLevel,
                educationLevel: change.educationLevel
            } },
            { runValidators: true, timestamps: false }
        );
        updated += result.modifiedCount;
    }
    return updated;
}

async function importLegacyJobs() {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
        throw new Error('MONGO_URI is not configured.');
    }
    assertMongoUriTarget(mongoUri);

    try {
        await mongoose.connect(mongoUri, { autoIndex: false });
        assertTargetDatabaseName(mongoose.connection.name);
        const requirementCountsBefore = await getRequirementCounts();

        const admin = await Staff.findOne({ email: 'admin@jobhire.example' }).lean();
        if (!admin) {
            throw new Error('The seeded JobHire administrator was not found.');
        }

        const legacyOrganization = await prepareLegacyOrganization();
        const targetJobs = await Job.find({}).lean();
        const targetFingerprints = new Set(targetJobs.map(getJobFingerprint));
        const targetById = new Map(targetJobs.map((job) => [String(job._id), job]));
        const targetBySource = new Map(targetJobs
            .filter((job) => job.sourceName && job.externalId)
            .map((job) => [`${job.sourceName}:${job.externalId}`, job]));

        const sourceFingerprints = new Set();
        const jobsToPersist = [];
        const totals = {
            read: 0,
            eligible: 0,
            missingOrInvalidDate: 0,
            afterCutoff: 0,
            exactSourceDuplicates: 0,
            exactTargetDuplicates: 0
        };

        for (const sourceDatabaseName of SOURCE_DATABASES) {
            const sourceJobs = await readLegacyJobs(sourceDatabaseName);
            let eligible = 0;

            for (const source of sourceJobs) {
                totals.read += 1;
                let payload = mapLegacyJob(
                    sourceDatabaseName,
                    source,
                    legacyOrganization.document._id,
                    admin._id
                );
                if (!payload) {
                    const createdAt = asDate(source.createdAt, 'createdAt', String(source._id))
                        || asDate(source.postedAt, 'postedAt', String(source._id));
                    if (!createdAt) {
                        totals.missingOrInvalidDate += 1;
                    } else {
                        totals.afterCutoff += 1;
                    }
                    continue;
                }

                eligible += 1;
                totals.eligible += 1;
                const sourceId = String(source._id);
                const sourceKey = `${sourceDatabaseName}:${sourceId}`;
                const existingSource = targetBySource.get(sourceKey);
                const stableId = existingSource?._id || getStableJobId(sourceDatabaseName, sourceId);
                payload = { ...payload, _id: stableId };

                const document = new Job(payload);
                await document.validate();
                const normalizedJob = document.toObject({ depopulate: true, versionKey: false });
                const fingerprint = getJobFingerprint(normalizedJob);

                if (sourceFingerprints.has(fingerprint)) {
                    totals.exactSourceDuplicates += 1;
                    continue;
                }
                sourceFingerprints.add(fingerprint);

                if (!existingSource && targetFingerprints.has(fingerprint)) {
                    totals.exactTargetDuplicates += 1;
                    continue;
                }

                const idConflict = targetById.get(String(stableId));
                if (idConflict && !existingSource) {
                    throw new Error(`Generated job ID for ${sourceKey} is already in use.`);
                }

                targetFingerprints.add(fingerprint);
                targetById.set(String(stableId), normalizedJob);
                targetBySource.set(sourceKey, normalizedJob);
                jobsToPersist.push(normalizedJob);
            }

            console.log(
                `${sourceDatabaseName}.jobs: read ${sourceJobs.length}, eligible ${eligible} `
                + `before ${IMPORT_CUTOFF.toISOString()}.`
            );
        }

        if (jobsToPersist.length > 0 && legacyOrganization.isNew) {
            await legacyOrganization.document.save();
            console.log(`Created verified organization "${LEGACY_ORGANIZATION_NAME}".`);
        }

        const counts = await persistJobs(jobsToPersist);
        const requirementsUpdated = await backfillExistingRequirements();
        const requirementCountsAfter = await getRequirementCounts();
        assertEveryRequirementEnumHasJobs(requirementCountsAfter);
        const totalJobs = await Job.countDocuments({});
        const importedIds = jobsToPersist.map((job) => job._id);
        const importedJobs = importedIds.length
            ? await Job.find({ _id: { $in: importedIds } })
                .populate('organization', 'name verificationStatus')
                .lean()
            : [];
        const publicJobs = importedJobs.filter((job) => (
            job.publicationStatus === 'published'
            && job.verificationStatus === 'verified'
            && (!job.applicationDeadline || job.applicationDeadline >= new Date())
            && job.organization?.verificationStatus === 'verified'
        ));

        console.log(
            `Migration summary: read ${totals.read}, eligible ${totals.eligible}, `
            + `inserted ${counts.inserted}, updated ${counts.updated}, unchanged ${counts.unchanged}, `
            + `exact duplicates skipped ${totals.exactSourceDuplicates + totals.exactTargetDuplicates}, `
            + `missing dates skipped ${totals.missingOrInvalidDate}, after-cutoff skipped ${totals.afterCutoff}.`
        );
        console.log(
            `jobhire.jobs total: ${totalJobs}; newly imported or updated records: `
            + `${counts.inserted + counts.updated}; requirement backfill updated: `
            + `${requirementsUpdated}; public imported jobs: ${publicJobs.length}.`
        );
        printRequirementCounts(requirementCountsBefore, requirementCountsAfter);

        if (totalJobs === 0 || publicJobs.length !== jobsToPersist.length) {
            throw new Error('Post-import verification found an empty target or a non-public imported job.');
        }
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    }
}

if (require.main === module) {
    importLegacyJobs().catch((error) => {
        const message = error?.message || String(error);
        const safeMessage = process.env.MONGO_URI
            ? message.replace(process.env.MONGO_URI, '[redacted MONGO_URI]')
            : message;
        console.error(`Legacy job import failed: ${safeMessage}`);
        process.exitCode = 1;
    });
}

module.exports = {
    importLegacyJobs,
    mapLegacyJob,
    normalizeEmploymentType,
    normalizeExperienceLevel,
    normalizeEducationLevel,
    inferRequirementLevels,
    getJobFingerprint,
    assertMongoUriTarget
};
