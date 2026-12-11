const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const express = require('express');
const mongoose = require('mongoose');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const knowledgeBase = require('../ai/rag/knowledgeBase');
const llmService = require('../ai/services/llmService');
const { errorHandler } = require('../middleware/errorMiddleware');

const originalReadyState = mongoose.connection.readyState;
const originalJobFind = Job.find;
const originalOrganizationDistinct = Organization.distinct;
const originalRetrieveContext = knowledgeBase.retrieveContext;
const originalGetLLMConfig = llmService.getLLMConfig;
const originalGenerateStructuredResponse = llmService.generateStructuredResponse;
const observedPrompts = [];
const capturedJobFilters = [];
const capturedLimits = [];
const capturedSorts = [];
const app = express();

Organization.distinct = async () => [];
knowledgeBase.retrieveContext = async () => [];
llmService.getLLMConfig = () => ({});
llmService.generateStructuredResponse = async ({ messages }) => {
    const request = JSON.parse(messages[1].content);
    observedPrompts.push(request);
    return {
        answer: 'Here are grounded JobHire search results.',
        sourceIds: request.sources.slice(0, 8).map((source) => source.id),
        suggestions: []
    };
};

const aiRoutes = require('../routes/aiRoutes');
mongoose.connection.readyState = 1;
app.use(express.json());
app.use('/api', aiRoutes);
app.use(errorHandler);

function publicJob(id, overrides = {}) {
    return {
        _id: id,
        title: 'Python Developer',
        company: 'Acacia Technologies',
        location: 'Nairobi, Kenya',
        workMode: 'hybrid',
        skills: ['Python', 'Django'],
        description: 'Build software services using Python and Django.',
        status: 'verified',
        createdAt: new Date(),
        ...overrides
    };
}

function queryResult(records) {
    return {
        populate() { return this; },
        sort(sort) {
            this.sortValue = sort;
            capturedSorts.push(sort);
            return this;
        },
        limit(limit) {
            this.limitValue = limit;
            capturedLimits.push(limit);
            return this;
        },
        then(resolve, reject) {
            return Promise.resolve(records.slice(0, this.limitValue)).then(resolve, reject);
        }
    };
}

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

async function ask(baseUrl, question) {
    const response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question })
    });
    return { status: response.status, body: await response.json() };
}

function withJobs(findJobs, run) {
    Job.find = (filter) => {
        capturedJobFilters.push(filter);
        return queryResult(findJobs(filter));
    };
    return run();
}

after(() => {
    mongoose.connection.readyState = originalReadyState;
    Job.find = originalJobFind;
    Organization.distinct = originalOrganizationDistinct;
    knowledgeBase.retrieveContext = originalRetrieveContext;
    llmService.getLLMConfig = originalGetLLMConfig;
    llmService.generateStructuredResponse = originalGenerateStructuredResponse;
});

test('broad job requests return the ten most recent public job cards with citations', async () => {
    observedPrompts.length = 0;
    capturedJobFilters.length = 0;
    capturedLimits.length = 0;
    capturedSorts.length = 0;
    const listings = Array.from({ length: 12 }, (_, index) => publicJob(
        `507f1f77bcf6${String(index + 1).padStart(12, '0')}`,
        {
            title: `Role ${index + 1}`,
            createdAt: new Date(Date.now() - index * 1000)
        }
    ));

    await withJobs(() => listings, async () => withServer(async (baseUrl) => {
        const result = await ask(baseUrl, 'Lists of jobs');
        assert.equal(result.status, 200);
        assert.equal(result.body.jobs.length, 10);
        assert.deepEqual(result.body.jobs.map((job) => job.title), Array.from(
            { length: 10 },
            (_, index) => `Role ${index + 1}`
        ));
        assert.equal(result.body.jobs[0].company, 'Acacia Technologies');
        assert.equal(result.body.jobs[0].location, 'Nairobi, Kenya');
        assert.equal(result.body.jobs[0].workMode, 'hybrid');
        assert.ok(result.body.citations.some((citation) => citation.id === result.body.jobs[0].id));
        assert.equal(capturedJobFilters.length, 1);
        assert.equal(capturedJobFilters[0].$and.length, 3);
        assert.equal(capturedLimits[0], 10);
        assert.deepEqual(capturedSorts[0], { createdAt: -1, _id: -1 });
        assert.equal(observedPrompts[0].sources.length, 10);
    }));
});

test('specific role and skill queries use non-stopword keywords across public job fields', async () => {
    observedPrompts.length = 0;
    capturedJobFilters.length = 0;
    capturedLimits.length = 0;
    const matchingJob = publicJob('507f1f77bcf86cd799439074');

    await withJobs((filter) => {
        if (filter.$and.length > 3) return [matchingJob];
        return [];
    }, async () => withServer(async (baseUrl) => {
        const result = await ask(baseUrl, 'Find Python developer jobs');
        assert.equal(result.status, 200);
        assert.equal(result.body.jobs.length, 1);
        assert.equal(result.body.jobs[0].title, 'Python Developer');
        assert.ok(result.body.citations.some((citation) => citation.type === 'job'));

        const keywordCondition = capturedJobFilters[0].$and[3].$or;
        assert.ok(keywordCondition.some((entry) => entry.skills?.$regex === '\\bpython\\b'));
        assert.ok(keywordCondition.some((entry) => entry.title?.$regex === '\\bdeveloper\\b'));
        assert.equal(capturedJobFilters[0].$and[3].$or.length, 10);
        assert.deepEqual(capturedLimits, [50]);
    }));
});

test('zero keyword matches fall back to the ten most recent public jobs', async () => {
    capturedJobFilters.length = 0;
    capturedLimits.length = 0;
    const fallbackJob = publicJob('507f1f77bcf86cd799439075');

    await withJobs((filter) => (filter.$and.length > 3 ? [] : [fallbackJob]), async () => (
        withServer(async (baseUrl) => {
            const result = await ask(baseUrl, 'Find Kubernetes platform jobs');
            assert.equal(result.status, 200);
            assert.equal(result.body.jobs.length, 1);
            assert.equal(result.body.jobs[0].id, fallbackJob._id);
            assert.equal(capturedJobFilters.length, 2);
            assert.deepEqual(capturedLimits, [50, 10]);
        })
    ));
});

test('career questions receive built-in interview and Kenya application sources', async () => {
    observedPrompts.length = 0;
    capturedJobFilters.length = 0;
    capturedLimits.length = 0;

    await withJobs(() => [], async () => withServer(async (baseUrl) => {
        const result = await ask(
            baseUrl,
            'What interview tips can help with applying to NGOs in Kenya?'
        );
        assert.equal(result.status, 200);
        assert.equal(result.body.jobs.length, 0);
        assert.ok(result.body.citations.some((citation) => citation.id === 'interview-preparation'));
        assert.ok(result.body.citations.some((citation) => citation.id === 'kenya-ngo-company-applications'));
        assert.ok(observedPrompts[0].sources.some((source) => source.type === 'resource'));
        assert.deepEqual(capturedLimits, [50, 10]);
    }));
});

test('an unrelated question only gets the no-source answer when no active jobs exist', async () => {
    await withJobs(() => [], async () => withServer(async (baseUrl) => {
        const result = await ask(baseUrl, 'Who won the chess tournament?');
        assert.equal(result.status, 200);
        assert.match(result.body.answer, /could not find/i);
        assert.deepEqual(result.body.citations, []);
        assert.deepEqual(result.body.jobs, []);
    }));
});
