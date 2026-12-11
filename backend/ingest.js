require('dotenv').config();

const mongoose = require('mongoose');
const Job = require('./models/Job');
require('./models/Organization');
require('./models/Staff');
const { getApplicationMethod } = require('./utils/jobDiscovery');
const { getPublicationStatus, getVerificationStatus, isPublicJob } = require('./utils/jobLifecycle');
const { getEmbedding } = require('./ai/services/embeddingService');
const { CAREER_RESOURCES } = require('./ai/rag/careerResources');
const {
    ensureVectorIndex,
    formatJobContent,
    KNOWLEDGE_COLLECTION,
    PUBLIC_ROLES
} = require('./ai/rag/knowledgeBase');

const PUBLIC_JOB_QUERY = {
    $and: [
        {
            $or: [
                { publicationStatus: 'published', verificationStatus: 'verified' },
                { publicationStatus: { $exists: false }, status: 'verified' }
            ]
        },
        {
            $or: [
                { applicationDeadline: null },
                { applicationDeadline: { $gte: new Date() } }
            ]
        }
    ]
};

function createJobKnowledgeRecord(job, embedding, indexedAt = new Date()) {
    const sourceId = String(job._id);
    const organizationVerificationStatus = job.organization
        ? job.organization.verificationStatus || null
        : null;
    return {
        _id: `job:${sourceId}`,
        sourceType: 'job',
        sourceId,
        visibility: 'public',
        accessRoles: [...PUBLIC_ROLES],
        publicationStatus: getPublicationStatus(job),
        verificationStatus: getVerificationStatus(job),
        organizationVerificationStatus,
        applicationDeadline: job.applicationDeadline || null,
        title: job.title,
        applicationMethod: getApplicationMethod(job),
        content: formatJobContent(job),
        embedding,
        indexedAt
    };
}

function createResourceKnowledgeRecord(resource, embedding, indexedAt = new Date()) {
    return {
        _id: `resource:${resource.id}`,
        sourceType: 'resource',
        sourceId: resource.id,
        visibility: 'public',
        accessRoles: [...PUBLIC_ROLES],
        title: resource.title,
        content: resource.content,
        embedding,
        indexedAt
    };
}

async function syncKnowledgeBase({
    collection = mongoose.connection.db?.collection(KNOWLEDGE_COLLECTION),
    jobs,
    embed = getEmbedding,
    now = new Date()
} = {}) {
    if (!collection) {
        throw new Error('MongoDB knowledge collection is not available');
    }

    const candidateJobs = jobs || await Job.find(PUBLIC_JOB_QUERY)
        .populate('organization', 'verificationStatus');
    const publicJobs = candidateJobs.filter((job) => isPublicJob(job, now));
    const records = [];

    for (const job of publicJobs) {
        const content = formatJobContent(job);
        const embedding = await embed(content, { logUsage: false });
        records.push(createJobKnowledgeRecord(job, embedding, now));
    }
    for (const resource of CAREER_RESOURCES) {
        const embedding = await embed(resource.content, { logUsage: false });
        records.push(createResourceKnowledgeRecord(resource, embedding, now));
    }

    if (records.length) {
        await collection.bulkWrite(records.map((record) => ({
            updateOne: {
                filter: { _id: record._id },
                update: {
                    $set: Object.fromEntries(
                        Object.entries(record).filter(([field]) => field !== '_id')
                    )
                },
                upsert: true
            }
        })), { ordered: true });
    }

    const activeJobIds = publicJobs.map((job) => String(job._id));
    await collection.deleteMany({
        sourceType: 'job',
        sourceId: { $nin: activeJobIds }
    });
    await collection.deleteMany({
        sourceType: 'resource',
        sourceId: { $nin: CAREER_RESOURCES.map((resource) => resource.id) }
    });

    return { jobs: publicJobs.length, resources: CAREER_RESOURCES.length };
}

async function runIngestion() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI must be configured before running knowledge ingestion');
    }
    await mongoose.connect(process.env.MONGO_URI);
    try {
        const collection = mongoose.connection.db.collection(KNOWLEDGE_COLLECTION);
        const counts = await syncKnowledgeBase({ collection });
        const index = await ensureVectorIndex(collection);
        return { ...counts, vectorIndex: index };
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    runIngestion()
        .then((counts) => {
            console.log(`[AI Ingestion] Indexed ${counts.jobs} public jobs and ${counts.resources} career resources.`);
        })
        .catch((error) => {
            console.error('[AI Ingestion] Failed:', error);
            process.exitCode = 1;
        });
}

module.exports = {
    PUBLIC_JOB_QUERY,
    createJobKnowledgeRecord,
    createResourceKnowledgeRecord,
    syncKnowledgeBase,
    runIngestion
};
