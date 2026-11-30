const mongoose = require('mongoose');
const Job = require('../../models/Job');
const { getApplicationMethod } = require('../../utils/jobDiscovery');
const { getPublicationStatus, getVerificationStatus, isPublicJob } = require('../../utils/jobLifecycle');
const { AIServiceError } = require('../services/providerClient');
const { getEmbedding } = require('../services/embeddingService');
const { CAREER_RESOURCES } = require('./careerResources');

const KNOWLEDGE_COLLECTION = 'jobhire_ai_documents';
const PUBLIC_ROLES = Object.freeze(['guest', 'jobseeker', 'employer', 'admin']);
const RESOURCE_BY_ID = new Map(CAREER_RESOURCES.map((resource) => [resource.id, resource]));

function normalizeRole(role) {
    if (role === 'student') return 'jobseeker';
    return PUBLIC_ROLES.includes(role) ? role : 'guest';
}

function buildPermissionFilter(role, now = new Date()) {
    const activeJobFilter = {
        $and: [
            { sourceType: 'job' },
            { publicationStatus: 'published' },
            { verificationStatus: 'verified' },
            { $or: [{ organizationVerificationStatus: null }, { organizationVerificationStatus: 'verified' }] },
            { $or: [{ applicationDeadline: null }, { applicationDeadline: { $gte: now } }] }
        ]
    };
    return {
        $and: [
            { visibility: 'public' },
            { accessRoles: normalizeRole(role) },
            {
                $or: [
                    { sourceType: 'resource' },
                    activeJobFilter
                ]
            }
        ]
    };
}

function formatJobContent(job) {
    const values = [
        `Title: ${job.title}`,
        `Employer: ${job.company}`,
        `Location: ${job.location}`,
        job.workMode ? `Work mode: ${job.workMode}` : '',
        job.employmentType ? `Employment type: ${job.employmentType}` : '',
        job.salary ? `Salary: ${job.salary}` : '',
        job.salaryMin !== undefined || job.salaryMax !== undefined
            ? `Salary range: ${job.salaryMin ?? 'unspecified'}-${job.salaryMax ?? 'unspecified'} ${job.currency || ''}`
            : '',
        job.applicationDeadline ? `Application deadline: ${new Date(job.applicationDeadline).toISOString().slice(0, 10)}` : '',
        `Application method: ${getApplicationMethod(job)}`,
        `Description: ${job.description || ''}`,
        Array.isArray(job.skills) && job.skills.length ? `Skills: ${job.skills.join(', ')}` : '',
        Array.isArray(job.requirements) && job.requirements.length ? `Requirements: ${job.requirements.join('; ')}` : ''
    ];
    return values.filter(Boolean).join('\n');
}

function sanitizeRetrievedDocuments(documents, role = 'guest', now = new Date()) {
    const normalizedRole = normalizeRole(role);
    return documents.filter((document) => {
        if (!document
            || document.visibility !== 'public'
            || !Array.isArray(document.accessRoles)
            || !document.accessRoles.includes(normalizedRole)) {
            return false;
        }
        if (document.sourceType === 'resource') {
            return RESOURCE_BY_ID.has(String(document.sourceId));
        }
        return document.sourceType === 'job'
            && document.publicationStatus === 'published'
            && document.verificationStatus === 'verified'
            && (!document.organizationVerificationStatus
                || document.organizationVerificationStatus === 'verified')
            && (!document.applicationDeadline
                || new Date(document.applicationDeadline).getTime() >= now.getTime())
            && Boolean(document.sourceId);
    });
}

function buildVectorPipeline(queryVector, role, limit = 8, now = new Date()) {
    const safeLimit = Math.min(20, Math.max(1, Number.isInteger(limit) ? limit : 8));
    return [
        {
            $vectorSearch: {
                index: process.env.AI_VECTOR_INDEX_NAME || 'jobhire_ai_vector_index',
                path: 'embedding',
                queryVector,
                numCandidates: Math.max(100, safeLimit * 20),
                limit: safeLimit,
                filter: buildPermissionFilter(role, now)
            }
        },
        {
            $project: {
                _id: 1,
                sourceType: 1,
                sourceId: 1,
                visibility: 1,
                accessRoles: 1,
                publicationStatus: 1,
                verificationStatus: 1,
                organizationVerificationStatus: 1,
                applicationDeadline: 1,
                title: 1,
                score: { $meta: 'vectorSearchScore' }
            }
        }
    ];
}

function buildVectorIndexDefinition() {
    const dimensions = Number(process.env.AI_VECTOR_DIMENSIONS) || 384;
    if (!Number.isInteger(dimensions) || dimensions < 1) {
        throw new TypeError('AI_VECTOR_DIMENSIONS must be a positive whole number');
    }
    return {
        name: process.env.AI_VECTOR_INDEX_NAME || 'jobhire_ai_vector_index',
        type: 'vectorSearch',
        definition: {
            fields: [
                { type: 'vector', path: 'embedding', numDimensions: dimensions, similarity: 'cosine' },
                ...[
                    'visibility',
                    'accessRoles',
                    'sourceType',
                    'publicationStatus',
                    'verificationStatus',
                    'organizationVerificationStatus',
                    'applicationDeadline'
                ].map((path) => ({ type: 'filter', path }))
            ]
        }
    };
}

async function ensureVectorIndex(collection) {
    if (typeof collection.listSearchIndexes !== 'function'
        || typeof collection.createSearchIndex !== 'function') {
        throw new Error('The configured MongoDB server does not support Atlas Vector Search indexes');
    }
    const definition = buildVectorIndexDefinition();
    const existing = await collection.listSearchIndexes().toArray();
    const existingIndex = existing.find((index) => index.name === definition.name);
    if (existingIndex) {
        const existingVector = existingIndex.definition?.fields?.find((field) => field.path === 'embedding');
        const configuredVector = definition.definition.fields.find((field) => field.path === 'embedding');
        if (existingVector?.numDimensions
            && existingVector.numDimensions !== configuredVector.numDimensions) {
            throw new Error('The existing AI vector index dimension does not match AI_VECTOR_DIMENSIONS');
        }
        return { name: definition.name, created: false };
    }
    await collection.createSearchIndex(definition);
    return { name: definition.name, created: true };
}

function publicJobCard(job) {
    return {
        id: String(job._id),
        title: job.title,
        company: job.company,
        location: job.location,
        country: job.country || '',
        county: job.county || '',
        city: job.city || '',
        settlement: job.settlement || '',
        workMode: job.workMode || '',
        employmentType: job.employmentType || job.jobType || '',
        salary: job.salary || '',
        salaryMin: job.salaryMin ?? null,
        salaryMax: job.salaryMax ?? null,
        currency: job.currency || '',
        applicationDeadline: job.applicationDeadline || null,
        applicationMethod: getApplicationMethod(job)
    };
}

async function retrieveContext({ query, role = 'guest', limit = 8, actorId }) {
    if (mongoose.connection.readyState !== 1) {
        throw new AIServiceError('The knowledge database is unavailable.', 503, 'AI_DATABASE_UNAVAILABLE');
    }
    const queryVector = await getEmbedding(query, { actorId, role, logUsage: true });
    const collection = mongoose.connection.db.collection(KNOWLEDGE_COLLECTION);
    const now = new Date();
    let hits;
    try {
        hits = await collection.aggregate(buildVectorPipeline(queryVector, role, limit, now)).toArray();
    } catch (error) {
        if (/vector.?search.*index|index.*not found/i.test(error.message || '')) {
            throw new AIServiceError(
                'The AI search index is missing or not ready. Run the knowledge ingestion command and wait for Atlas to finish indexing.',
                503,
                'AI_VECTOR_INDEX_UNAVAILABLE'
            );
        }
        throw error;
    }
    const safeHits = sanitizeRetrievedDocuments(hits, role, now);
    const jobSourceIds = [...new Set(
        safeHits.filter((document) => document.sourceType === 'job').map((document) => String(document.sourceId))
    )];
    const jobs = jobSourceIds.length
        ? await Job.find({ _id: { $in: jobSourceIds } }).populate('organization', 'verificationStatus')
        : [];
    const publicJobs = new Map(
        jobs.filter((job) => isPublicJob(job, now)).map((job) => [String(job._id), job])
    );

    return safeHits.flatMap((document) => {
        const id = String(document.sourceId);
        if (document.sourceType === 'resource') {
            const resource = RESOURCE_BY_ID.get(id);
            return resource ? [{
                id,
                type: 'resource',
                title: resource.title,
                content: resource.content,
                score: document.score
            }] : [];
        }
        const job = publicJobs.get(id);
        return job ? [{
            id,
            type: 'job',
            title: job.title,
            content: formatJobContent(job),
            score: document.score,
            job: publicJobCard(job)
        }] : [];
    });
}

module.exports = {
    KNOWLEDGE_COLLECTION,
    PUBLIC_ROLES,
    buildPermissionFilter,
    buildVectorPipeline,
    buildVectorIndexDefinition,
    ensureVectorIndex,
    formatJobContent,
    sanitizeRetrievedDocuments,
    publicJobCard,
    retrieveContext,
    normalizeRole
};
