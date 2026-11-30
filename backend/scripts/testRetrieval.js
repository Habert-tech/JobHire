const path = require('path');

require('dotenv').config({
    path: path.resolve(__dirname, '../.env'),
    quiet: true
});

const mongoose = require('mongoose');
const Job = require('../models/Job');
const { isPublicJob } = require('../utils/jobLifecycle');
const { CAREER_RESOURCES } = require('../ai/rag/careerResources');
const {
    buildVectorPipeline,
    KNOWLEDGE_COLLECTION,
    sanitizeRetrievedDocuments
} = require('../ai/rag/knowledgeBase');

const QUESTION = 'What software engineering jobs are available?';
const ROLE = 'guest';
const UNFILTERED_LIMIT = 5;
const CHAT_LIMIT = 8;
const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';
const VECTOR_PATH = 'embedding';

let embeddingPipelinePromise;

async function embedQuestion(text) {
    if (!embeddingPipelinePromise) {
        embeddingPipelinePromise = import('@xenova/transformers')
            .then(({ pipeline }) => pipeline('feature-extraction', EMBEDDING_MODEL));
    }
    const pipeline = await embeddingPipelinePromise;
    const output = await pipeline(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
}

function safeErrorMessage(error) {
    const message = error?.message || String(error);
    const mongoUri = process.env.MONGO_URI;
    return mongoUri ? message.replaceAll(mongoUri, '[redacted MONGO_URI]') : message;
}

function describeTopResults(results) {
    if (!results.length) {
        console.log('Unfiltered top results: none');
        return;
    }
    console.log('Unfiltered top results:');
    for (const [index, result] of results.entries()) {
        const text = typeof result.content === 'string'
            ? result.content.replace(/\s+/g, ' ').slice(0, 80)
            : '';
        console.log(JSON.stringify({
            rank: index + 1,
            score: result.score,
            textPreview: text
        }));
    }
}

async function runSearch(collection, pipeline, label) {
    try {
        return { results: await collection.aggregate(pipeline).toArray() };
    } catch (error) {
        console.error(`${label} failed: ${safeErrorMessage(error)}`);
        return { error };
    }
}

function printFinalDiagnosis({
    documentCount,
    sampleEmbeddingLength,
    queryEmbeddingLength,
    unfiltered,
    filtered,
    sanitizedCount,
    finalSourceCount
}) {
    if (documentCount === 0) {
        console.log('FINAL: Zero results start at the knowledge collection; it contains no documents.');
    } else if (unfiltered.error) {
        console.log('FINAL: The unfiltered vectorSearch stage errored; result counts could not be determined.');
    } else if (unfiltered.results.length === 0) {
        console.log('FINAL: The unfiltered vectorSearch stage returns zero results.');
    } else if (filtered.error) {
        console.log('FINAL: The guest-filtered vectorSearch stage errored; result counts could not be determined.');
    } else if (filtered.results.length === 0) {
        console.log('FINAL: The guest permission filter reduces vectorSearch results to zero.');
    } else if (sanitizedCount === 0) {
        console.log('FINAL: Chat post-search safety validation reduces results to zero.');
    } else if (finalSourceCount === 0) {
        console.log('FINAL: Live job/resource validation reduces results to zero.');
    } else {
        console.log('FINAL: No retrieval stage returns zero results for this question.');
    }

    if (sampleEmbeddingLength !== null && queryEmbeddingLength !== sampleEmbeddingLength) {
        console.log(
            `Embedding dimension note: sample stored ${sampleEmbeddingLength}, query ${queryEmbeddingLength}.`
        );
    }
}

async function testRetrieval() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not configured in backend/.env.');
    }

    try {
        await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
    } catch (error) {
        console.log('FINAL: MongoDB connection failed; retrieval was not executed.');
        throw error;
    }
    try {
        const databaseName = mongoose.connection.name;
        const collection = mongoose.connection.db.collection(KNOWLEDGE_COLLECTION);
        const documentCount = await collection.countDocuments({});
        console.log(`Database: ${databaseName}`);
        console.log(`Collection: ${KNOWLEDGE_COLLECTION}`);
        console.log(`Document count: ${documentCount}`);

        const sample = await collection.findOne({});
        const sampleEmbeddingLength = Array.isArray(sample?.embedding)
            ? sample.embedding.length
            : null;
        console.log(`Sample field names: ${sample ? Object.keys(sample).join(', ') : '(no sample document)'}`);
        console.log(`Sample embedding array length: ${sampleEmbeddingLength ?? '(not an array or missing)'}`);

        try {
            const indexes = await collection.listSearchIndexes().toArray();
            console.log('Atlas search indexes:');
            if (!indexes.length) console.log('(none)');
            for (const index of indexes) {
                console.log(JSON.stringify({
                    name: index.name,
                    type: index.type,
                    status: index.status,
                    definition: index.definition
                }));
            }
        } catch (error) {
            console.error(`Could not list Atlas search indexes: ${safeErrorMessage(error)}`);
        }

        let queryVector;
        try {
            queryVector = await embedQuestion(QUESTION);
        } catch (error) {
            console.error(`Question embedding failed: ${safeErrorMessage(error)}`);
            console.log('FINAL: Query embedding failed; vector-search stages were not run.');
            throw error;
        }
        console.log(`Question embedding dimensions: ${queryVector.length}`);

        const chatPipeline = buildVectorPipeline(queryVector, ROLE, CHAT_LIMIT);
        const chatSearch = chatPipeline[0].$vectorSearch;
        const unfilteredSearch = await runSearch(collection, [
            {
                $vectorSearch: {
                    index: chatSearch.index,
                    path: VECTOR_PATH,
                    queryVector,
                    numCandidates: Math.max(100, UNFILTERED_LIMIT * 20),
                    limit: UNFILTERED_LIMIT
                }
            },
            {
                $project: {
                    content: 1,
                    score: { $meta: 'vectorSearchScore' }
                }
            }
        ], 'Unfiltered vectorSearch');

        if (unfilteredSearch.results) {
            console.log(`Unfiltered vectorSearch results: ${unfilteredSearch.results.length}`);
            describeTopResults(unfilteredSearch.results);
        }

        const now = new Date();
        const filteredSearch = await runSearch(
            collection,
            buildVectorPipeline(queryVector, ROLE, CHAT_LIMIT, now),
            'Guest-filtered vectorSearch'
        );
        let sanitizedCount = 0;
        let finalSourceCount = 0;

        if (filteredSearch.results) {
            console.log(`Guest-filtered vectorSearch results: ${filteredSearch.results.length}`);
            console.log(
                `After score threshold: ${filteredSearch.results.length} `
                + '(no score threshold is configured in the chat retrieval path).'
            );

            const safeHits = sanitizeRetrievedDocuments(filteredSearch.results, ROLE, now);
            sanitizedCount = safeHits.length;
            console.log(`After chat post-search safety validation: ${sanitizedCount}`);

            const jobSourceIds = [...new Set(
                safeHits
                    .filter((hit) => hit.sourceType === 'job')
                    .map((hit) => String(hit.sourceId))
            )];
            const jobs = jobSourceIds.length
                ? await Job.find({ _id: { $in: jobSourceIds } })
                    .populate('organization', 'verificationStatus')
                    .lean()
                : [];
            const publicJobIds = new Set(
                jobs.filter((job) => isPublicJob(job, now)).map((job) => String(job._id))
            );
            const resourceIds = new Set(CAREER_RESOURCES.map((resource) => resource.id));
            finalSourceCount = safeHits.filter((hit) => (
                hit.sourceType === 'resource'
                    ? resourceIds.has(String(hit.sourceId))
                    : publicJobIds.has(String(hit.sourceId))
            )).length;
            console.log(`After live job/resource validation: ${finalSourceCount}`);
        }

        printFinalDiagnosis({
            documentCount,
            sampleEmbeddingLength,
            queryEmbeddingLength: queryVector.length,
            unfiltered: unfilteredSearch,
            filtered: filteredSearch,
            sanitizedCount,
            finalSourceCount
        });
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    testRetrieval().catch((error) => {
        console.error(`Retrieval diagnostic failed: ${safeErrorMessage(error)}`);
        process.exitCode = 1;
    });
}

module.exports = { testRetrieval, embedQuestion };
