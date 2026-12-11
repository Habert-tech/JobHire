const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const axios = require('axios');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'ai-engineering-test-secret';

const AIUsageLog = require('../models/AIUsageLog');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const aiRoutes = require('../routes/aiRoutes');
const { errorHandler } = require('../middleware/errorMiddleware');
const { evaluateStructuredOutput } = require('../ai/evaluators/outputEvaluator');
const {
    buildPermissionFilter,
    buildVectorPipeline,
    sanitizeRetrievedDocuments,
    normalizeRole,
    KNOWLEDGE_COLLECTION
} = require('../ai/rag/knowledgeBase');
const { CAREER_RESOURCES } = require('../ai/rag/careerResources');
const { executeTool, getToolDefinitionsForRole } = require('../ai/tools/registry');
const { AIServiceError, postJsonWithRetry } = require('../ai/services/providerClient');
const {
    generateStructuredResponse,
    getLLMConfig,
    buildGeminiRequest,
    parseJsonContent
} = require('../ai/services/llmService');
const { syncKnowledgeBase } = require('../ingest');
const { getEmbedding } = require('../ai/services/embeddingService');

const userId = '507f1f77bcf86cd799439061';
const publicJobId = '507f1f77bcf86cd799439062';
const expiredJobId = '507f1f77bcf86cd799439063';

const app = express();
app.use(express.json());
app.use('/api', aiRoutes);
app.use(errorHandler);

async function withServer(run) {
    const server = await new Promise((resolve) => {
        const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    try {
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

async function withModelStubs(stubs, run) {
    const originals = [];
    for (const [model, methods] of stubs) {
        for (const [name, replacement] of Object.entries(methods)) {
            originals.push([model, name, model[name]]);
            model[name] = replacement;
        }
    }
    try {
        await run();
    } finally {
        for (const [model, name, original] of originals.reverse()) {
            model[name] = original;
        }
    }
}

function publicJobRecord(id, overrides = {}) {
    return {
        _id: id,
        title: 'Field Assistant',
        company: 'Community Organization',
        location: 'Kakuma, Turkana',
        description: 'Support community programmes.',
        status: 'verified',
        ...overrides
    };
}

test('RAG filters are role-scoped and reject private application and recruiter data', () => {
    const now = new Date('2026-11-18T09:00:00.000Z');
    const filter = buildPermissionFilter('student', now);
    const pipeline = buildVectorPipeline([0.1, 0.2], 'jobseeker', 4, now);
    const validJob = {
        sourceType: 'job',
        sourceId: publicJobId,
        visibility: 'public',
        accessRoles: ['jobseeker'],
        publicationStatus: 'published',
        verificationStatus: 'verified',
        organizationVerificationStatus: 'verified',
        applicationDeadline: new Date('2026-11-20T00:00:00.000Z')
    };
    const documents = [
        validJob,
        { ...validJob, sourceId: expiredJobId, applicationDeadline: new Date('2026-11-17T00:00:00.000Z') },
        { ...validJob, sourceId: 'draft-job', publicationStatus: 'pending' },
        { ...validJob, sourceId: 'other-role', accessRoles: ['admin'] },
        { ...validJob, sourceType: 'application', sourceId: 'private-cv', visibility: 'private', resumeText: 'private CV' },
        { ...validJob, sourceType: 'recruiterNote', sourceId: 'private-note', visibility: 'private', content: 'private recruiter notes' },
        {
            sourceType: 'resource',
            sourceId: CAREER_RESOURCES[0].id,
            visibility: 'public',
            accessRoles: ['jobseeker']
        }
    ];

    assert.equal(normalizeRole('student'), 'jobseeker');
    assert.deepEqual(filter.$and[1], { accessRoles: 'jobseeker' });
    assert.equal(pipeline[0].$vectorSearch.index, 'jobhire_ai_vector_index');
    assert.equal(pipeline[0].$vectorSearch.filter.$and[0].visibility, 'public');
    assert.deepEqual(
        sanitizeRetrievedDocuments(documents, 'jobseeker', now).map((document) => document.sourceId),
        [publicJobId, CAREER_RESOURCES[0].id]
    );
    assert.equal(KNOWLEDGE_COLLECTION, 'jobhire_ai_documents');
});

test('ingestion writes only current published vacancies and public career resources to one collection', async () => {
    const operations = [];
    const deletions = [];
    const collection = {
        async bulkWrite(writes) {
            operations.push(...writes);
        },
        async deleteMany(filter) {
            deletions.push(filter);
        }
    };
    const now = new Date('2026-11-18T09:00:00.000Z');
    const publicJob = publicJobRecord(publicJobId, {
        publicationStatus: 'published',
        verificationStatus: 'verified',
        status: 'verified'
    });
    const legacyPublicJob = publicJobRecord('507f1f77bcf86cd799439064', { status: 'verified' });
    const expiredJob = publicJobRecord(expiredJobId, {
        publicationStatus: 'published',
        verificationStatus: 'verified',
        applicationDeadline: new Date('2026-11-17T00:00:00.000Z')
    });
    const pendingJob = publicJobRecord('507f1f77bcf86cd799439065', {
        publicationStatus: 'pending',
        verificationStatus: 'pending'
    });

    const result = await syncKnowledgeBase({
        collection,
        jobs: [publicJob, legacyPublicJob, expiredJob, pendingJob],
        embed: async () => [0.2, 0.4],
        now
    });

    assert.deepEqual(result, { jobs: 2, resources: CAREER_RESOURCES.length });
    const records = operations.map((operation) => operation.updateOne.update.$set);
    assert.equal(records.some((record) => record._id), false);
    assert.deepEqual(
        records.filter((record) => record.sourceType === 'job').map((record) => record.sourceId),
        [publicJobId, '507f1f77bcf86cd799439064']
    );
    assert.ok(records.filter((record) => record.sourceType === 'resource')
        .every((record) => record.visibility === 'public' && record.accessRoles.includes('jobseeker')));
    assert.equal(deletions.length, 2);
    assert.equal(deletions[0].sourceType, 'job');
    assert.equal(deletions[1].sourceType, 'resource');
});

test('tool registry exposes only the authenticated role’s read and drafting tools', async () => {
    const candidateTools = getToolDefinitionsForRole('jobseeker').map((tool) => tool.name);
    const employerTools = getToolDefinitionsForRole('employer').map((tool) => tool.name);
    const adminTools = getToolDefinitionsForRole('admin').map((tool) => tool.name);

    assert.ok(candidateTools.includes('getUserApplications'));
    assert.ok(candidateTools.includes('analyzeResumeGap'));
    assert.ok(!candidateTools.includes('getPlatformStatistics'));
    assert.ok(employerTools.includes('summarizeJobApplicants'));
    assert.ok(!employerTools.includes('getPendingModerationQueue'));
    assert.deepEqual(adminTools, ['getPlatformStatistics', 'getPendingModerationQueue']);

    await assert.rejects(
        executeTool('getPlatformStatistics', {}, { role: 'jobseeker', userId }),
        (error) => error instanceof AIServiceError && error.statusCode === 403
    );
    await assert.rejects(
        executeTool('searchJobs', { limit: 50 }, { role: 'jobseeker', userId }),
        (error) => error instanceof AIServiceError && error.statusCode === 400
    );
});

test('employer applicant summaries are scoped to a job owned by the requester', async () => {
    let capturedFilter;
    await withModelStubs([
        [Job, {
            findOne: async (filter) => {
                capturedFilter = filter;
                return null;
            }
        }]
    ], async () => {
        await assert.rejects(
            executeTool(
                'summarizeJobApplicants',
                { jobId: publicJobId },
                { role: 'employer', userId }
            ),
            (error) => error instanceof AIServiceError && error.statusCode === 404
        );
        assert.deepEqual(capturedFilter, { _id: publicJobId, postedBy: userId });
    });
});

test('structured output evaluator checks schema, source grounding, and hiring-claim guardrails', () => {
    const valid = {
        answer: 'This published listing matches your location preference.',
        sourceIds: [publicJobId],
        suggestions: []
    };
    assert.equal(evaluateStructuredOutput('jobSearch', valid, {
        allowedSourceIds: [publicJobId]
    }).valid, true);
    assert.equal(evaluateStructuredOutput('jobSearch', {
        ...valid,
        sourceIds: ['invented-job-id']
    }, { allowedSourceIds: [publicJobId] }).valid, false);
    assert.equal(evaluateStructuredOutput('jobSearch', {
        ...valid,
        answer: 'You have a 90% probability of being hired.'
    }, { allowedSourceIds: [publicJobId] }).valid, false);
    assert.equal(evaluateStructuredOutput('resumeAnalysis', {
        extractedSkills: [],
        experienceSummary: '',
        gaps: [],
        candidateReviewRequired: false,
        caveats: []
    }).valid, false);
});

test('missing LLM credentials return 503 instead of a fabricated assistant response', async () => {
    const names = [
        'AI_PROVIDER',
        'AI_LLM_PROVIDER',
        'AI_LLM_API_KEY',
        'OPENROUTER_API_KEY',
        'OPENAI_API_KEY',
        'GEMINI_API_KEY'
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    process.env.AI_PROVIDER = 'gemini';
    for (const name of names.slice(1)) delete process.env[name];
    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question: 'Find remote jobs in Kenya' })
            });
            const body = await response.json();
            assert.equal(response.status, 503);
            assert.equal(body.code, 'AI_LLM_NOT_CONFIGURED');
            assert.equal(Object.hasOwn(body, 'answer'), false);
        });
    } finally {
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('/api/chat logs the failing retrieval stage and HTTP status', async () => {
    const previousProvider = process.env.AI_PROVIDER;
    const previousGeminiKey = process.env.GEMINI_API_KEY;
    const previousReadyState = mongoose.connection.readyState;
    const originalConsoleError = console.error;
    const logEntries = [];
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'gemini-test-key';
    mongoose.connection.readyState = 0;
    console.error = (...args) => logEntries.push(args);

    try {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question: 'Find remote jobs in Kenya' })
            });
            const body = await response.json();
            assert.equal(response.status, 503);
            assert.equal(body.code, 'AI_DATABASE_UNAVAILABLE');
        });
        assert.deepEqual(logEntries, [[
            '[AI Chat Error]',
            { stage: 'retrieval', httpStatus: 503, errorCode: 'AI_DATABASE_UNAVAILABLE' }
        ]]);
    } finally {
        if (previousProvider === undefined) delete process.env.AI_PROVIDER;
        else process.env.AI_PROVIDER = previousProvider;
        if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousGeminiKey;
        mongoose.connection.readyState = previousReadyState;
        console.error = originalConsoleError;
    }
});

test('/api/chat logs retrieval stats only in development and includes provider HTTP status on generation failure', async () => {
    const knowledgeBase = require('../ai/rag/knowledgeBase');
    const llmService = require('../ai/services/llmService');
    const { AIServiceError } = require('../ai/services/providerClient');
    const controllerPath = require.resolve('../controllers/aiController');
    const cachedController = require.cache[controllerPath];
    const originalRetrieveContext = knowledgeBase.retrieveContext;
    const originalGetLLMConfig = llmService.getLLMConfig;
    const originalGenerateStructuredResponse = llmService.generateStructuredResponse;
    const originalJobFind = Job.find;
    const originalOrganizationDistinct = Organization.distinct;
    const originalConsoleInfo = console.info;
    const originalConsoleError = console.error;
    const previousNodeEnv = process.env.NODE_ENV;
    const previousReadyState = mongoose.connection.readyState;
    const infoEntries = [];

    knowledgeBase.retrieveContext = async () => [{
        id: 'resume-basics',
        type: 'resource',
        title: 'Resume preparation basics',
        content: 'Use clear contact details and concise experience bullets.',
        score: 0.87
    }];
    llmService.getLLMConfig = () => ({});
    llmService.generateStructuredResponse = async () => {
        throw new AIServiceError(
            'The AI provider could not complete the request.',
            502,
            'AI_PROVIDER_ERROR',
            { statusCode: 401, errorCode: 'invalid_api_key' }
        );
    };
    delete require.cache[controllerPath];
    const { chat } = require('../controllers/aiController');
    console.info = (...args) => infoEntries.push(args);
    console.error = () => {};

    async function requestChat() {
        const response = {
            statusCode: 200,
            body: null,
            status(statusCode) {
                this.statusCode = statusCode;
                return this;
            },
            json(body) {
                this.body = body;
                return this;
            }
        };
        await chat({ body: { question: 'Find career resources' } }, response, (error) => {
            throw error;
        });
        return response;
    }

    try {
        process.env.NODE_ENV = 'development';
        mongoose.connection.readyState = 1;
        Organization.distinct = async () => [];
        Job.find = () => ({
            populate() { return this; },
            sort() { return this; },
            limit() { return this; },
            then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); }
        });
        const developmentResponse = await requestChat();
        assert.equal(developmentResponse.statusCode, 502);
        assert.deepEqual(developmentResponse.body, {
            message: 'AI answer generation failed.',
            code: 'AI_PROVIDER_ERROR',
            providerHttpStatus: 401
        });
        assert.deepEqual(infoEntries, [[
            '[AI Chat Retrieval]',
            { retrievedChunks: 6, topScore: 0.87 }
        ]]);

        process.env.NODE_ENV = 'test';
        await requestChat();
        assert.equal(infoEntries.length, 1);
    } finally {
        knowledgeBase.retrieveContext = originalRetrieveContext;
        llmService.getLLMConfig = originalGetLLMConfig;
        llmService.generateStructuredResponse = originalGenerateStructuredResponse;
        Job.find = originalJobFind;
        Organization.distinct = originalOrganizationDistinct;
        console.info = originalConsoleInfo;
        console.error = originalConsoleError;
        if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousNodeEnv;
        mongoose.connection.readyState = previousReadyState;
        delete require.cache[controllerPath];
        if (cachedController) require.cache[controllerPath] = cachedController;
    }
});

test('OpenAI legacy environment variables configure the chat provider', () => {
    const names = [
        'AI_LLM_PROVIDER',
        'AI_LLM_API_KEY',
        'OPENROUTER_API_KEY',
        'AI_LLM_BASE_URL',
        'AI_LLM_MODEL',
        'AI_PROVIDER',
        'OPENAI_API_KEY',
        'AI_MODEL'
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    for (const name of names) delete process.env[name];
    process.env.AI_PROVIDER = 'openai';
    process.env.OPENAI_API_KEY = 'openai-test-key';
    process.env.AI_MODEL = 'gpt-test-model';

    try {
        assert.deepEqual(getLLMConfig(), {
            apiKey: 'openai-test-key',
            provider: 'openai',
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-test-model'
        });
    } finally {
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('OpenRouter is the default chat provider and supports a model override', () => {
    const names = [
        'AI_PROVIDER',
        'AI_LLM_PROVIDER',
        'OPENROUTER_API_KEY',
        'OPENROUTER_MODEL',
        'GEMINI_API_KEY',
        'AI_LLM_API_KEY'
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    for (const name of names) delete process.env[name];
    process.env.OPENROUTER_API_KEY = 'openrouter-test-key';

    try {
        assert.deepEqual(getLLMConfig(), {
            apiKey: 'openrouter-test-key',
            provider: 'openrouter',
            baseUrl: 'https://openrouter.ai/api/v1',
            model: 'openai/gpt-4o-mini'
        });
        process.env.OPENROUTER_MODEL = 'meta-llama/llama-3.3-70b-instruct';
        assert.equal(getLLMConfig().model, 'meta-llama/llama-3.3-70b-instruct');
    } finally {
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('OpenRouter chat uses the OpenAI-compatible request and response shape', async () => {
    const names = [
        'AI_PROVIDER',
        'AI_LLM_PROVIDER',
        'OPENROUTER_API_KEY',
        'OPENROUTER_MODEL',
        'AI_LLM_API_KEY',
        'AI_LLM_BASE_URL',
        'AI_LLM_MODEL',
        'AI_MODEL',
        'GEMINI_API_KEY'
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    const originalPost = axios.post;
    const originalCreate = AIUsageLog.create;
    const requests = [];
    const entries = [];
    for (const name of names) delete process.env[name];
    process.env.OPENROUTER_API_KEY = 'openrouter-test-key';
    process.env.OPENROUTER_MODEL = 'openai/gpt-4o-mini';
    axios.post = async (...request) => {
        requests.push(request);
        return {
            data: {
                choices: [{
                    message: {
                        content: JSON.stringify({
                            answer: 'A source-backed answer.',
                            sourceIds: [publicJobId],
                            suggestions: []
                        })
                    }
                }],
                usage: { prompt_tokens: 31, completion_tokens: 12 }
            }
        };
    };
    AIUsageLog.create = async (entry) => {
        entries.push(entry);
        return entry;
    };

    try {
        const output = await generateStructuredResponse({
            messages: [{ role: 'user', content: 'Find a job.' }],
            schemaName: 'jobSearch',
            purpose: 'chat',
            validationContext: { allowedSourceIds: [publicJobId] }
        });

        assert.equal(output.answer, 'A source-backed answer.');
        assert.equal(requests.length, 1);
        assert.equal(requests[0][0], 'https://openrouter.ai/api/v1/chat/completions');
        assert.equal(requests[0][2].headers.Authorization, 'Bearer openrouter-test-key');
        assert.equal(requests[0][1].model, 'openai/gpt-4o-mini');
        assert.deepEqual(requests[0][1].messages, [{ role: 'user', content: 'Find a job.' }]);
        assert.deepEqual(requests[0][1].response_format, { type: 'json_object' });
        assert.equal(entries.length, 1);
        assert.equal(entries[0].provider, 'openrouter');
        assert.equal(entries[0].promptTokens, 31);
        assert.equal(entries[0].completionTokens, 12);
    } finally {
        axios.post = originalPost;
        AIUsageLog.create = originalCreate;
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('OpenRouter errors do not expose the API key in errors or logs', async () => {
    const names = ['AI_PROVIDER', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL'];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    const originalPost = axios.post;
    const originalCreate = AIUsageLog.create;
    const originalConsoleError = console.error;
    const apiKey = 'openrouter-secret-test-key';
    const logEntries = [];
    for (const name of names) delete process.env[name];
    process.env.AI_PROVIDER = 'openrouter';
    process.env.OPENROUTER_API_KEY = apiKey;
    axios.post = async () => {
        const error = new Error('provider response detail');
        error.response = {
            status: 401,
            data: { error: { code: 'invalid_api_key', message: `Invalid key: ${apiKey}` } }
        };
        throw error;
    };
    AIUsageLog.create = async (entry) => entry;
    console.error = (...args) => logEntries.push(args);

    try {
        await assert.rejects(
            generateStructuredResponse({
                messages: [{ role: 'user', content: 'Find a job.' }],
                schemaName: 'jobSearch',
                purpose: 'chat'
            }),
            (error) => {
                assert.equal(error.code, 'AI_PROVIDER_ERROR');
                assert.equal(error.statusCode, 502);
                assert.ok(!JSON.stringify(error).includes(apiKey));
                assert.ok(!error.message.includes(apiKey));
                return true;
            }
        );
        assert.ok(!JSON.stringify(logEntries).includes(apiKey));
        assert.deepEqual(logEntries[0], [
            '[AI Provider] Request failed',
            {
                httpStatus: 401,
                errorCode: 'invalid_api_key',
                reason: 'provider_client_error',
                attempts: 1
            }
        ]);
    } finally {
        axios.post = originalPost;
        AIUsageLog.create = originalCreate;
        console.error = originalConsoleError;
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('Gemini requests use the REST format and parse structured candidate text', async () => {
    const names = [
        'AI_PROVIDER',
        'GEMINI_API_KEY',
        'AI_MODEL',
        'AI_LLM_PROVIDER',
        'AI_LLM_API_KEY',
        'AI_LLM_MODEL',
        'AI_LLM_BASE_URL'
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    const originalPost = axios.post;
    const originalCreate = AIUsageLog.create;
    const requests = [];
    const entries = [];
    for (const name of names) delete process.env[name];
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'gemini-test-key';
    process.env.AI_MODEL = 'gemini-3.8-flash';

    try {
        assert.equal(getLLMConfig().provider, 'gemini');
        axios.post = async (...request) => {
            requests.push(request);
            return {
                data: {
                    candidates: [{
                        content: {
                            parts: [
                                { thought: true, text: 'Internal thinking text is not the final answer.' },
                                { text: `\`\`\`json\n${JSON.stringify({
                                    answer: 'A source-backed answer.',
                                    sourceIds: [publicJobId],
                                    suggestions: []
                                })}\n\`\`\`` }
                            ]
                        }
                    }],
                    usageMetadata: { promptTokenCount: 27, candidatesTokenCount: 9 }
                }
            };
        };
        AIUsageLog.create = async (entry) => {
            entries.push(entry);
            return entry;
        };

        const messages = [
            { role: 'system', content: 'Return structured JSON.' },
            { role: 'system', content: '  ' },
            { role: 'user', content: 'Find a job.' },
            { role: 'user', content: '' },
            { role: 'assistant', content: 'I will search.' }
        ];
        assert.deepEqual(buildGeminiRequest(messages), {
            systemInstruction: { parts: [{ text: 'Return structured JSON.' }] },
            contents: [
                { role: 'user', parts: [{ text: 'Find a job.' }] },
                { role: 'model', parts: [{ text: 'I will search.' }] }
            ],
            generationConfig: { responseMimeType: 'application/json' }
        });

        const output = await generateStructuredResponse({
            messages,
            schemaName: 'jobSearch',
            purpose: 'chat',
            validationContext: { allowedSourceIds: [publicJobId] }
        });

        assert.equal(output.answer, 'A source-backed answer.');
        assert.equal(requests.length, 1);
        assert.equal(
            requests[0][0],
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
        );
        assert.deepEqual(requests[0][2].headers, {
            'x-goog-api-key': 'gemini-test-key',
            'Content-Type': 'application/json'
        });
        assert.deepEqual(requests[0][1], buildGeminiRequest(messages));
        assert.equal(entries.length, 1);
        assert.equal(entries[0].provider, 'gemini');
        assert.equal(entries[0].promptTokens, 27);
        assert.equal(entries[0].completionTokens, 9);
        assert.deepEqual(parseJsonContent(`\`\`\`json\n${JSON.stringify({
            answer: 'Fenced JSON.',
            sourceIds: [],
            suggestions: []
        })}\n\`\`\``), {
            answer: 'Fenced JSON.',
            sourceIds: [],
            suggestions: []
        });
    } finally {
        axios.post = originalPost;
        AIUsageLog.create = originalCreate;
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('Gemini falls back to the alternate Flash model on overload or missing model', async () => {
    const names = ['AI_PROVIDER', 'GEMINI_API_KEY', 'AI_MODEL', 'AI_LLM_PROVIDER'];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    const originalPost = axios.post;
    const originalCreate = AIUsageLog.create;
    const originalWarn = console.warn;
    const logEntries = [];
    const usageEntries = [];

    for (const name of names) delete process.env[name];
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'gemini-test-key';
    process.env.AI_MODEL = 'gemini-3.8-flash';
    AIUsageLog.create = async (entry) => {
        usageEntries.push(entry);
        return entry;
    };
    console.warn = (...args) => logEntries.push(args);

    try {
        for (const failure of [
            {
                status: 404,
                code: 404,
                providerStatus: 'NOT_FOUND',
                message: 'Model not found',
                failuresBeforeSuccess: 1,
                expectedModels: ['gemini-3.8-flash', 'gemini-3.1-flash-lite']
            },
            {
                status: 400,
                code: 400,
                providerStatus: 'INVALID_ARGUMENT',
                message: 'Model is not supported',
                failuresBeforeSuccess: 1,
                expectedModels: ['gemini-3.8-flash', 'gemini-3.1-flash-lite']
            },
            {
                status: 503,
                code: 503,
                providerStatus: 'UNAVAILABLE',
                message: 'Busy',
                failuresBeforeSuccess: 2,
                expectedModels: [
                    'gemini-3.8-flash',
                    'gemini-3.1-flash-lite',
                    'gemini-3.5-flash-lite'
                ]
            }
        ]) {
            const requests = [];
            axios.post = async (...request) => {
                requests.push(request);
                if (requests.length <= failure.failuresBeforeSuccess) {
                    const error = new Error('provider response message is not logged');
                    error.response = {
                        status: failure.status,
                        data: {
                            error: {
                                code: failure.code,
                                status: failure.providerStatus,
                                message: failure.message
                            }
                        }
                    };
                    throw error;
                }
                return {
                    data: {
                        candidates: [{
                            content: {
                                parts: [{
                                    text: JSON.stringify({
                                        answer: 'A source-backed answer.',
                                        sourceIds: [publicJobId],
                                        suggestions: []
                                    })
                                }]
                            }
                        }]
                    }
                };
            };

            const output = await generateStructuredResponse({
                messages: [{ role: 'user', content: 'Find a job.' }],
                schemaName: 'jobSearch',
                purpose: 'chat',
                validationContext: { allowedSourceIds: [publicJobId] }
            });

            assert.equal(output.answer, 'A source-backed answer.');
            assert.deepEqual(
                requests.map(([url]) => url.match(/models\/([^:]+):generateContent/)[1]),
                failure.expectedModels
            );
            assert.equal(usageEntries.at(-1).model, failure.expectedModels.at(-1));
        }
        assert.equal(logEntries.length, 4);

        let invalidRequestCalls = 0;
        const warningCount = logEntries.length;
        axios.post = async () => {
            invalidRequestCalls += 1;
            const error = new Error('invalid request');
            error.response = {
                status: 400,
                data: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Invalid JSON payload' } }
            };
            throw error;
        };
        await assert.rejects(
            generateStructuredResponse({
                messages: [{ role: 'user', content: 'Find a job.' }],
                schemaName: 'jobSearch',
                purpose: 'chat',
                validationContext: { allowedSourceIds: [publicJobId] }
            }),
            (error) => error instanceof AIServiceError
                && error.providerReason !== 'model_unavailable'
        );
        assert.equal(invalidRequestCalls, 1);
        assert.equal(logEntries.length, warningCount);
    } finally {
        axios.post = originalPost;
        AIUsageLog.create = originalCreate;
        console.warn = originalWarn;
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('remote embedding provider failures are reported as embedding errors', async () => {
    const names = [
        'AI_EMBEDDING_PROVIDER',
        'AI_EMBEDDING_API_KEY',
        'OPENAI_API_KEY',
        'AI_EMBEDDING_BASE_URL',
        'AI_EMBEDDING_MODEL'
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));
    const originalPost = axios.post;
    for (const name of names) delete process.env[name];
    process.env.AI_EMBEDDING_PROVIDER = 'openai-compatible';
    process.env.AI_EMBEDDING_API_KEY = 'embedding-test-key';
    axios.post = async () => {
        const error = new Error('provider response detail should not escape');
        error.response = {
            status: 401,
            data: { error: { code: 'invalid_api_key', message: 'private response detail' } }
        };
        throw error;
    };

    try {
        await assert.rejects(
            getEmbedding('search query'),
            (error) => error instanceof AIServiceError
                && error.code === 'AI_EMBEDDING_UNAVAILABLE'
                && error.statusCode === 503
                && error.providerStatusCode === 401
                && error.providerErrorCode === 'invalid_api_key'
        );
    } finally {
        axios.post = originalPost;
        for (const [name, value] of previous) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test('provider failures log only sanitized HTTP status and provider error code', async () => {
    const originalPost = axios.post;
    const originalConsoleError = console.error;
    const logEntries = [];
    axios.post = async () => {
        const error = new Error('provider response text must not be logged');
        error.response = {
            status: 401,
            data: { error: { code: 'invalid_api_key', message: 'sensitive provider detail' } }
        };
        throw error;
    };
    console.error = (...args) => logEntries.push(args);

    try {
        await assert.rejects(
            postJsonWithRetry(
                'https://api.openai.com/v1/chat/completions',
                { Authorization: 'Bearer test-key' },
                {}
            ),
            (error) => error instanceof AIServiceError
                && error.statusCode === 502
                && error.code === 'AI_PROVIDER_ERROR'
                && error.providerStatusCode === 401
                && error.providerErrorCode === 'invalid_api_key'
        );
        assert.deepEqual(logEntries, [[
            '[AI Provider] Request failed',
            {
                httpStatus: 401,
                errorCode: 'invalid_api_key',
                reason: 'provider_client_error',
                attempts: 1
            }
        ]]);
    } finally {
        axios.post = originalPost;
        console.error = originalConsoleError;
    }
});

test('provider does not retry client errors or request timeouts', async () => {
    const originalPost = axios.post;
    const originalConsoleError = console.error;
    const calls = [];
    const logs = [];
    console.error = (...args) => logs.push(args);

    try {
        for (const status of [400, 401, 403, 404]) {
            calls.length = 0;
            axios.post = async () => {
                calls.push(status);
                const error = new Error('do not log response content');
                error.response = { status, data: { error: { code: 'INVALID_ARGUMENT' } } };
                throw error;
            };
            await assert.rejects(postJsonWithRetry('https://example.test/generate', {}, {}), AIServiceError);
            assert.equal(calls.length, 1);
        }

        calls.length = 0;
        axios.post = async () => {
            calls.push('timeout');
            const error = new Error('request timeout');
            error.code = 'ECONNABORTED';
            throw error;
        };
        await assert.rejects(postJsonWithRetry('https://example.test/generate', {}, {}), AIServiceError);
        assert.equal(calls.length, 1);
        assert.ok(logs.some(([, details]) => details.reason === 'request_timeout' && details.attempts === 1));
        assert.ok(logs.every(([, details]) => !Object.hasOwn(details, 'message')));
    } finally {
        axios.post = originalPost;
        console.error = originalConsoleError;
    }
});

test('provider usage is logged without storing prompts or generated content', async () => {
    const previousKey = process.env.AI_LLM_API_KEY;
    const previousProvider = process.env.AI_PROVIDER;
    const previousBaseUrl = process.env.AI_LLM_BASE_URL;
    const previousModel = process.env.AI_LLM_MODEL;
    const originalPost = axios.post;
    const originalCreate = AIUsageLog.create;
    const entries = [];
    const requests = [];
    process.env.AI_PROVIDER = 'openai';
    process.env.AI_LLM_API_KEY = 'test-key';
    process.env.AI_LLM_BASE_URL = 'https://api.openai.com/v1';
    process.env.AI_LLM_MODEL = 'gpt-4o-mini';
    axios.post = async (...request) => {
        requests.push(request);
        return {
            data: {
                choices: [{
                    message: {
                        content: JSON.stringify({
                            answer: 'A source-backed answer.',
                            sourceIds: [publicJobId],
                            suggestions: []
                        })
                    }
                }],
                usage: { prompt_tokens: 31, completion_tokens: 12 }
            }
        };
    };
    AIUsageLog.create = async (entry) => {
        entries.push(entry);
        return entry;
    };
    try {
        const output = await generateStructuredResponse({
            messages: [{ role: 'user', content: 'secret prompt text' }],
            schemaName: 'jobSearch',
            role: 'guest',
            purpose: 'chat',
            validationContext: { allowedSourceIds: [publicJobId] }
        });
        assert.equal(output.answer, 'A source-backed answer.');
        assert.equal(requests.length, 1);
        assert.equal(requests[0][0], 'https://api.openai.com/v1/chat/completions');
        assert.equal(requests[0][2].headers.Authorization, 'Bearer test-key');
        assert.equal(requests[0][2].headers['Content-Type'], 'application/json');
        assert.equal(requests[0][1].model, 'gpt-4o-mini');
        assert.deepEqual(requests[0][1].messages, [{ role: 'user', content: 'secret prompt text' }]);
        assert.deepEqual(requests[0][1].response_format, { type: 'json_object' });
        assert.equal(entries.length, 1);
        assert.equal(entries[0].promptTokens, 31);
        assert.equal(entries[0].completionTokens, 12);
        assert.equal(entries[0].outcome, 'success');
        assert.equal(Object.hasOwn(entries[0], 'prompt'), false);
    } finally {
        axios.post = originalPost;
        AIUsageLog.create = originalCreate;
        if (previousKey === undefined) delete process.env.AI_LLM_API_KEY;
        else process.env.AI_LLM_API_KEY = previousKey;
        if (previousProvider === undefined) delete process.env.AI_PROVIDER;
        else process.env.AI_PROVIDER = previousProvider;
        if (previousBaseUrl === undefined) delete process.env.AI_LLM_BASE_URL;
        else process.env.AI_LLM_BASE_URL = previousBaseUrl;
        if (previousModel === undefined) delete process.env.AI_LLM_MODEL;
        else process.env.AI_LLM_MODEL = previousModel;
    }
});
