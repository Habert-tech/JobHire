const assert = require('node:assert/strict');
const { test } = require('node:test');

const Job = require('../models/Job');
const Organization = require('../models/Organization');
const jobController = require('../controllers/jobController');

const employerId = '507f1f77bcf86cd799439051';
const organizationId = '507f1f77bcf86cd799439052';
const jobId = '507f1f77bcf86cd799439053';

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

async function invokeController(handler, request) {
    const response = createResponse();
    let forwardedError;
    await handler(request, response, (error) => {
        forwardedError = error;
    });
    if (forwardedError) {
        throw forwardedError;
    }
    return response;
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

function validPosting(fields = {}) {
    return {
        title: 'Field Coordinator',
        company: 'Community Organization',
        location: 'Kakuma',
        description: 'Support field work.',
        publicationStatus: 'draft',
        ...fields
    };
}

test('job schema provides company link and application instruction defaults and limits', async () => {
    const job = new Job(validPosting());

    for (const field of ['companyWebsite', 'companyLinkedin', 'companyInstagram', 'companyTiktok']) {
        assert.equal(job[field], '');
        assert.equal(Job.schema.path(field).instance, 'String');
    }
    assert.equal(job.applicationInstructions, '');
    assert.equal(Job.schema.path('applicationInstructions').options.maxlength, 1500);
    await assert.rejects(
        () => new Job(validPosting({ applicationInstructions: 'x'.repeat(1501) })).validate(),
        (error) => error.name === 'ValidationError' && Boolean(error.errors.applicationInstructions)
    );
    await assert.rejects(
        () => new Job(validPosting({ companyWebsite: 'javascript:alert(1)' })).validate(),
        (error) => error.name === 'ValidationError' && Boolean(error.errors.companyWebsite)
    );
});

test('job create and update normalize optional company links and trim instructions', async () => {
    let created;
    let updated;
    await withModelStubs([
        [Organization, {
            findOne: async () => ({ _id: organizationId, verificationStatus: 'pending' })
        }],
        [Job, {
            findOne: async (filter) => (
                filter._id === jobId
                    ? {
                        _id: jobId,
                        postedBy: employerId,
                        publicationStatus: 'draft',
                        verificationStatus: 'pending'
                    }
                    : null
            ),
            create: async (posting) => {
                created = posting;
                return posting;
            },
            findOneAndUpdate: async (filter, updates, options) => {
                updated = { filter, updates, options };
                return { _id: jobId, ...updates };
            }
        }]
    ], async () => {
        const createdResponse = await invokeController(jobController.createJob, {
            user: { id: employerId, role: 'employer' },
            body: validPosting({
                companyWebsite: '  company.example/about  ',
                companyLinkedin: 'linkedin.com/company/community-org',
                companyInstagram: '',
                companyTiktok: 'https://tiktok.example/@community-org',
                applicationInstructions: '  Three interview stages.  '
            })
        });

        assert.equal(createdResponse.statusCode, 201);
        assert.equal(created.companyWebsite, 'https://company.example/about');
        assert.equal(created.companyLinkedin, 'https://linkedin.com/company/community-org');
        assert.equal(created.companyInstagram, '');
        assert.equal(created.companyTiktok, 'https://tiktok.example/@community-org');
        assert.equal(created.applicationInstructions, 'Three interview stages.');

        const updatedResponse = await invokeController(jobController.updateJob, {
            params: { id: jobId },
            user: { id: employerId, role: 'employer' },
            body: {
                companyWebsite: ' company.example/careers ',
                companyLinkedin: '',
                applicationInstructions: ' Bring references. '
            }
        });

        assert.equal(updatedResponse.statusCode, 200);
        assert.equal(updated.updates.companyWebsite, 'https://company.example/careers');
        assert.equal(updated.updates.companyLinkedin, '');
        assert.equal(updated.updates.applicationInstructions, 'Bring references.');
        assert.deepEqual(updated.filter, { _id: jobId, postedBy: employerId });
        assert.deepEqual(updated.options, { returnDocument: 'after', runValidators: true });
    });
});

test('job controllers reject unsafe company links and instructions over 1500 characters', async () => {
    let createCalls = 0;
    let updateCalls = 0;
    await withModelStubs([
        [Organization, {
            findOne: async () => ({ _id: organizationId, verificationStatus: 'pending' })
        }],
        [Job, {
            findOne: async () => ({ _id: jobId, publicationStatus: 'draft' }),
            create: async () => {
                createCalls += 1;
                return {};
            },
            findOneAndUpdate: async () => {
                updateCalls += 1;
                return {};
            }
        }]
    ], async () => {
        const unsafeCreate = await invokeController(jobController.createJob, {
            user: { id: employerId, role: 'employer' },
            body: validPosting({ companyWebsite: 'javascript:alert(1)' })
        });
        assert.equal(unsafeCreate.statusCode, 400);

        const longInstructions = await invokeController(jobController.updateJob, {
            params: { id: jobId },
            user: { id: employerId, role: 'employer' },
            body: { applicationInstructions: 'x'.repeat(1501) }
        });
        assert.equal(longInstructions.statusCode, 400);
        assert.equal(createCalls, 0);
        assert.equal(updateCalls, 0);
    });
});
