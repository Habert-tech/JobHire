const mongoose = require('mongoose');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const { escapeRegex, publicJobConditions } = require('../utils/jobDiscovery');
const { isPublicJob } = require('../utils/jobLifecycle');
const { availableTools, runRequestedTool } = require('../ai/agents/assistantAgent');
const { buildJobSearchPrompt } = require('../ai/prompts/jobSearchPrompts');
const knowledgeBase = require('../ai/rag/knowledgeBase');
const { formatJobContent, publicJobCard } = knowledgeBase;
const { CAREER_RESOURCES } = require('../ai/rag/careerResources');
const { AIServiceError } = require('../ai/services/providerClient');
const { generateStructuredResponse, getLLMConfig } = require('../ai/services/llmService');

const JOB_KEYWORD_FIELDS = Object.freeze(['title', 'company', 'location', 'skills', 'description']);
const QUESTION_STOP_WORDS = new Set([
    'a', 'an', 'and', 'any', 'are', 'available', 'can', 'do', 'find', 'for', 'from',
    'give', 'has', 'have', 'how', 'i', 'in', 'is', 'jobs', 'job', 'list', 'lists',
    'me', 'my', 'of', 'on', 'or', 'please', 'show', 'the', 'to', 'what', 'where',
    'which', 'with'
]);
const JOB_OR_CAREER_QUESTION = /\b(job|jobs|career|careers|role|roles|position|positions|vacancy|vacancies|employment|work|resume|cv|interview|apply|applying|application|ngo|ngos|profile|skill|skills|hiring|software|engineer|developer|python|java|data|nurse|teacher|analyst|intern|driver|accountant|marketing|sales|finance|security|technician|mechanic|project|coordinator|officer|assistant)\b/i;
const NO_SOURCE_ANSWER = 'I could not find a published vacancy or career resource that supports an answer.';
const NO_ACTIVE_JOBS_ANSWER = 'There are no currently active public job listings to show. Try again later or adjust your search.';

function stripStopWords(question) {
    const words = question.toLowerCase().match(/[a-z0-9]+/g) || [];
    return [...new Set(words.filter((word) => !QUESTION_STOP_WORDS.has(word)))].slice(0, 20);
}

function buildActiveJobFilter(now, keywords = [], verifiedOrganizationIds = []) {
    const conditions = publicJobConditions(now, verifiedOrganizationIds);

    if (keywords.length) {
        conditions.push({
            $or: keywords.flatMap((keyword) => JOB_KEYWORD_FIELDS.map((field) => ({
                [field]: { $regex: `\\b${escapeRegex(keyword)}\\b`, $options: 'i' }
            })))
        });
    }

    return { $and: conditions };
}

function matchesKeywords(job, keywords) {
    if (!keywords.length) return true;
    const text = JOB_KEYWORD_FIELDS
        .flatMap((field) => Array.isArray(job[field]) ? job[field] : [job[field]])
        .filter((value) => typeof value === 'string')
        .join(' ')
        .toLowerCase();
    return keywords.some((keyword) => new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'i').test(text));
}

async function findActiveJobs({ now, keywords, verifiedOrganizationIds, limit }) {
    const filter = buildActiveJobFilter(now, keywords, verifiedOrganizationIds);
    const records = await Job.find(filter)
        .populate('organization', 'verificationStatus')
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit);
    return records.filter((job) => isPublicJob(job, now));
}

function getCareerResources(question, keywords) {
    const wordSet = new Set(keywords);
    const generalCareerQuestion = /\bcareer(s)?\b/i.test(question);
    return CAREER_RESOURCES.filter((resource) => (
        generalCareerQuestion
        || resource.keywords.some((keyword) => wordSet.has(keyword))
    ));
}

function createJobSource(job) {
    const card = publicJobCard(job);
    return {
        id: card.id,
        type: 'job',
        title: job.title,
        content: formatJobContent(job),
        job: card
    };
}

function createResourceSource(resource) {
    return {
        id: resource.id,
        type: 'resource',
        title: resource.title,
        content: resource.content
    };
}

function getUserId(req) {
    return req.user?._id || req.user?.id;
}

function logChatError(stage, error, statusCode) {
    const providerStatusCode = Number.isInteger(error?.providerStatusCode)
        ? error.providerStatusCode
        : undefined;
    const httpStatus = providerStatusCode
        || (Number.isInteger(error?.statusCode) ? error.statusCode : statusCode);
    const rawCode = error?.providerErrorCode || error?.code || 'AI_CHAT_ERROR';
    const errorCode = typeof rawCode === 'string'
        ? rawCode.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'AI_CHAT_ERROR'
        : 'AI_CHAT_ERROR';
    console.error('[AI Chat Error]', { stage, httpStatus, errorCode });
}

async function chat(req, res, next) {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 1200) {
        logChatError('validation', null, 400);
        return res.status(400).json({ message: 'A question of 1 to 1200 characters is required' });
    }
    let stage = 'configuration';
    try {
        getLLMConfig();
        stage = 'retrieval';
        if (mongoose.connection.readyState !== 1) {
            throw new AIServiceError('The knowledge database is unavailable.', 503, 'AI_DATABASE_UNAVAILABLE');
        }
        const now = new Date();
        const keywords = stripStopWords(question);
        const verifiedOrganizationIds = await Organization.distinct(
            '_id',
            { verificationStatus: 'verified' }
        );
        const keywordJobs = keywords.length
            ? await findActiveJobs({
                now,
                keywords,
                verifiedOrganizationIds,
                limit: 50
            })
            : [];
        const matches = keywordJobs.filter((job) => matchesKeywords(job, keywords));
        const jobs = matches.length
            ? matches.slice(0, 10)
            : await findActiveJobs({
                now,
                keywords: [],
                verifiedOrganizationIds,
                limit: 10
            });
        const jobSources = jobs.map(createJobSource);
        const careerSources = getCareerResources(question, keywords).map(createResourceSource);
        const directSources = [...jobSources, ...careerSources];

        if (!directSources.length && !JOB_OR_CAREER_QUESTION.test(question)) {
            return res.status(200).json({
                answer: NO_SOURCE_ANSWER,
                citations: [],
                jobs: []
            });
        }
        if (!jobSources.length && !careerSources.length) {
            return res.status(200).json({
                answer: NO_ACTIVE_JOBS_ANSWER,
                citations: [],
                jobs: []
            });
        }

        let semanticSources = [];
        try {
            semanticSources = await knowledgeBase.retrieveContext({
                query: question,
                role: 'guest',
                limit: 8
            });
        } catch (error) {
            const rawCode = error?.providerErrorCode || error?.code || 'AI_SEMANTIC_RETRIEVAL_FAILED';
            const code = typeof rawCode === 'string'
                ? rawCode.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'AI_SEMANTIC_RETRIEVAL_FAILED'
                : 'AI_SEMANTIC_RETRIEVAL_FAILED';
            console.warn('[AI Chat Retrieval Fallback]', { code });
        }
        const sourceIds = new Set(directSources.map((source) => source.id));
        const sources = [
            ...directSources,
            ...semanticSources.filter((source) => !sourceIds.has(source.id))
        ];
        if (process.env.NODE_ENV === 'development') {
            console.info('[AI Chat Retrieval]', {
                retrievedChunks: sources.length,
                topScore: semanticSources[0]?.score ?? null
            });
        }
        stage = 'prompt_build';
        const prompt = buildJobSearchPrompt(question, sources);
        stage = 'generation';
        const output = await generateStructuredResponse({
            ...prompt,
            role: 'guest',
            purpose: 'chat',
            validationContext: { allowedSourceIds: sources.map((source) => source.id) }
        });
        stage = 'response_build';
        const cited = new Set(output.sourceIds);
        const citationById = new Map(
            sources
                .filter((source) => cited.has(source.id) || source.type === 'job')
                .map(({ id, type, title }) => [id, { id, type, title }])
        );
        for (const source of careerSources) {
            citationById.set(source.id, {
                id: source.id,
                type: source.type,
                title: source.title
            });
        }
        return res.status(200).json({
            answer: output.answer,
            citations: [...citationById.values()],
            jobs: jobSources.map(({ job }) => job)
        });
    } catch (error) {
        logChatError(stage, error, 500);
        if (error instanceof AIServiceError) {
            return res.status(error.statusCode).json({
                message: stage === 'generation' ? 'AI answer generation failed.' : error.message,
                code: error.code,
                ...(stage === 'generation'
                    ? { providerHttpStatus: error.providerStatusCode ?? null }
                    : {})
            });
        }
        return next(error);
    }
}

async function listTools(req, res) {
    return res.status(200).json({ tools: availableTools(req.user?.role) });
}

async function invokeTool(req, res, next) {
    const toolName = req.params.toolName;
    const input = req.body?.arguments;
    try {
        const result = await runRequestedTool({
            role: req.user?.role,
            userId: getUserId(req),
            toolName,
            input
        });
        return res.status(200).json({ tool: toolName, result });
    } catch (error) {
        if (error instanceof AIServiceError) {
            return res.status(error.statusCode).json({ message: error.message, code: error.code });
        }
        return next(error);
    }
}

module.exports = {
    chat,
    listTools,
    invokeTool,
    stripStopWords,
    buildActiveJobFilter,
    getCareerResources
};
