const Job = require('../models/Job');
const { LEGACY_EMPLOYMENT_TYPES } = require('./jobEmploymentTypes');

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function exactMatch(value) {
    return { $regex: `^${escapeRegex(value)}$`, $options: 'i' };
}

function getApplicationMethod(job) {
    if (job?.applicationMethod === 'external' || (!job?.applicationMethod && job?.applicationUrl)) {
        return 'external';
    }
    return 'internal';
}

function buildDuplicateQuery(job) {
    if (job.applicationMethod === 'external' && job.sourceName && job.externalId) {
        return {
            applicationMethod: 'external',
            sourceName: exactMatch(job.sourceName),
            externalId: exactMatch(job.externalId),
            publicationStatus: { $nin: ['expired', 'rejected'] }
        };
    }

    if (![job.title, job.company, job.location].every((value) => (
        typeof value === 'string' && value.trim()
    ))) {
        return null;
    }

    const query = {
        title: exactMatch(job.title),
        company: exactMatch(job.company),
        location: exactMatch(job.location),
        publicationStatus: { $nin: ['expired', 'rejected', 'closed'] },
        status: { $nin: ['expired', 'rejected', 'closed'] }
    };
    if (job.organization) {
        query.organization = job.organization;
    } else {
        query.postedBy = job.postedBy;
    }
    return query;
}

function publicJobConditions(now, verifiedOrganizationIds = []) {
    return [
        {
            $or: [
                { publicationStatus: 'published', verificationStatus: 'verified' },
                { publicationStatus: { $exists: false }, status: 'verified' }
            ]
        },
        {
            $or: [
                { applicationDeadline: null },
                { applicationDeadline: { $gte: now } }
            ]
        },
        {
            $or: [
                { organization: null },
                { organization: { $in: verifiedOrganizationIds } }
            ]
        }
    ];
}

function buildJobSearchFilter(filters, now, verifiedOrganizationIds = []) {
    const conditions = publicJobConditions(now, verifiedOrganizationIds);

    if (filters.keyword) {
        conditions.push({ $text: { $search: filters.keyword } });
    }
    if (filters.employer) {
        conditions.push({ company: filters.employer });
    }
    if (filters.category) {
        conditions.push({ category: filters.category });
    }
    if (filters.country) {
        conditions.push({ country: filters.country });
    }
    if (filters.county) {
        conditions.push({ county: filters.county });
    }
    if (filters.settlement) {
        conditions.push({
            $or: [
                { settlement: filters.settlement },
                { city: filters.settlement }
            ]
        });
    }
    if (filters.city) {
        conditions.push({ city: filters.city });
    }
    if (filters.location) {
        const locationRegex = { $regex: escapeRegex(filters.location), $options: 'i' };
        conditions.push({
            $or: [
                { country: filters.location },
                { county: filters.location },
                { settlement: filters.location },
                { city: filters.location },
                { country: locationRegex },
                { county: locationRegex },
                { settlement: locationRegex },
                { city: locationRegex },
                { location: locationRegex }
            ]
        });
    }
    if (filters.workMode) {
        const workModeConditions = [{ workMode: filters.workMode }];
        if (filters.workMode === 'remote') {
            workModeConditions.push({
                workMode: { $exists: false },
                jobType: 'Remote'
            });
        }
        conditions.push({ $or: workModeConditions });
    }
    if (filters.employmentType) {
        const employmentConditions = [{ employmentType: filters.employmentType }];
        const legacyType = LEGACY_EMPLOYMENT_TYPES[filters.employmentType];
        if (legacyType) {
            employmentConditions.push({
                employmentType: { $exists: false },
                jobType: legacyType
            });
        }
        conditions.push({ $or: employmentConditions });
    }
    if (filters.experienceLevel) {
        conditions.push({ experienceLevel: filters.experienceLevel });
    }
    if (filters.educationLevel) {
        conditions.push({ educationLevel: filters.educationLevel });
    }
    if (filters.salaryMin !== undefined || filters.salaryMax !== undefined) {
        const salaryCondition = {};
        if (filters.salaryMin !== undefined) {
            salaryCondition.salaryMax = { $gte: filters.salaryMin };
        }
        if (filters.salaryMax !== undefined) {
            salaryCondition.salaryMin = { $lte: filters.salaryMax };
        }
        conditions.push(salaryCondition);
    }

    return { $and: conditions };
}

function getJobSort(sort) {
    if (sort === 'deadline') {
        return { applicationDeadline: 1, createdAt: -1, _id: -1 };
    }
    if (sort === 'salary') {
        return { salaryMin: -1, createdAt: -1, _id: -1 };
    }
    return { createdAt: -1, _id: -1 };
}

function parseInteger(value, fallback, minimum, maximum, name) {
    if (value === undefined || value === '') {
        return fallback;
    }
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
        throw new TypeError(`${name} must be a whole number`);
    }
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < minimum || number > maximum) {
        throw new RangeError(`${name} must be between ${minimum} and ${maximum}`);
    }
    return number;
}

function parseAmount(value, name) {
    if (value === undefined || value === '') {
        return undefined;
    }
    if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value)) {
        throw new TypeError(`${name} must be a non-negative number`);
    }
    const amount = Number(value);
    if (!Number.isFinite(amount)) {
        throw new TypeError(`${name} must be a non-negative number`);
    }
    return amount;
}

function readFilter(query, name, maximumLength = 120) {
    const value = query[name];
    if (value === undefined || value === '') {
        return '';
    }
    if (typeof value !== 'string') {
        throw new TypeError(`${name} must be a single text value`);
    }
    const normalized = value.trim();
    if (normalized.length > maximumLength) {
        throw new RangeError(`${name} must be ${maximumLength} characters or fewer`);
    }
    return normalized;
}

function parseJobSearchQuery(query = {}) {
    const page = parseInteger(query.page, 1, 1, 100000, 'page');
    const limit = parseInteger(query.limit, 12, 1, 50, 'limit');
    const sortInput = readFilter(query, 'sort', 20);
    const sort = sortInput === '-createdAt' || sortInput === 'newest' || !sortInput
        ? 'newest'
        : sortInput;
    if (!['newest', 'deadline', 'salary'].includes(sort)) {
        throw new TypeError('sort must be newest, deadline, or salary');
    }

    const workMode = readFilter(query, 'workMode', 20);
    if (workMode && !Job.WORK_MODES.includes(workMode)) {
        throw new TypeError('workMode is invalid');
    }
    const employmentType = readFilter(query, 'employmentType', 30);
    if (employmentType && !Job.EMPLOYMENT_TYPES.includes(employmentType)) {
        throw new TypeError('employmentType is invalid');
    }
    const experienceLevel = readFilter(query, 'experienceLevel', 20);
    if (experienceLevel && !Job.EXPERIENCE_LEVELS.includes(experienceLevel)) {
        throw new TypeError('experienceLevel is invalid');
    }
    const educationLevel = readFilter(query, 'educationLevel', 20);
    if (educationLevel && !Job.EDUCATION_LEVELS.includes(educationLevel)) {
        throw new TypeError('educationLevel is invalid');
    }

    const salaryMin = parseAmount(query.salaryMin, 'salaryMin');
    const salaryMax = parseAmount(query.salaryMax, 'salaryMax');
    if (salaryMin !== undefined && salaryMax !== undefined && salaryMin > salaryMax) {
        throw new RangeError('salaryMin cannot be greater than salaryMax');
    }

    return {
        page,
        limit,
        sort,
        keyword: readFilter(query, 'keyword'),
        employer: readFilter(query, 'employer'),
        category: readFilter(query, 'category'),
        country: readFilter(query, 'country', 100),
        county: readFilter(query, 'county', 100),
        settlement: readFilter(query, 'settlement', 120),
        city: readFilter(query, 'city', 120),
        location: readFilter(query, 'location', 120),
        workMode,
        employmentType,
        experienceLevel,
        educationLevel,
        salaryMin,
        salaryMax
    };
}

module.exports = {
    buildDuplicateQuery,
    buildJobSearchFilter,
    escapeRegex,
    getApplicationMethod,
    getJobSort,
    parseJobSearchQuery,
    publicJobConditions
};
