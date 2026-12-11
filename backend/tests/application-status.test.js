const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'application-status-test-secret';

const emailModulePath = require.resolve('../utils/sendEmail');
require(emailModulePath);
const sendEmailModule = require.cache[emailModulePath];
const originalSendEmail = sendEmailModule.exports;
const sentEmails = [];
let failEmailDelivery = false;
sendEmailModule.exports = async (email) => {
    sentEmails.push(email);
    if (failEmailDelivery) {
        const error = new Error('Temporary mail service failure');
        error.code = 'ETEMP';
        throw error;
    }
};

const Application = require('../models/Application');
const Job = require('../models/Job');
const Staff = require('../models/Staff');
const applicationRoutes = require('../routes/applicationRoutes');
const { errorHandler } = require('../middleware/errorMiddleware');

const applicationId = '507f1f77bcf86cd799439032';
const jobId = '507f1f77bcf86cd799439031';
const employerId = '507f1f77bcf86cd799439033';
const applicantId = '507f1f77bcf86cd799439035';

const app = express();
app.use(express.json());
app.use('/api/applications', applicationRoutes);
app.use(errorHandler);

function tokenFor(id) {
    return jwt.sign({ id }, process.env.JWT_SECRET);
}

async function withServer(run) {
    const server = await new Promise((resolve) => {
        const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    const { port } = server.address();
    try {
        await run(`http://127.0.0.1:${port}`);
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

function updateQuery(value) {
    return {
        populate() {
            return this;
        },
        then(resolve, reject) {
            return Promise.resolve(value).then(resolve, reject);
        }
    };
}

function authorizedEmployer() {
    return async (id) => ({ _id: id, role: 'employer' });
}

function statusRouteStubs(ownerId = employerId) {
    const updatedApplication = {
        _id: applicationId,
        job: { _id: jobId, title: 'Program Coordinator', company: 'Community Works' },
        applicant: { _id: applicantId, name: 'Candidate <One>', email: 'candidate@example.test' },
        status: 'shortlisted',
        employerNote: 'Please review <the portfolio>.'
    };

    return [
        [Staff, { findById: authorizedEmployer() }],
        [Application, {
            findById: async () => ({ _id: applicationId, job: jobId }),
            findOneAndUpdate: (filter, update, options) => {
                assert.deepEqual(filter, { _id: applicationId, job: jobId });
                assert.equal(update.$set.status, 'shortlisted');
                assert.equal(update.$set.employerNote, 'Please review <the portfolio>.');
                assert.equal(options.runValidators, true);
                return updateQuery(updatedApplication);
            }
        }],
        [Job, {
            findOne: async (filter) => (
                filter.postedBy === ownerId ? { _id: jobId } : null
            )
        }]
    ];
}

after(() => {
    sendEmailModule.exports = originalSendEmail;
});

test('application pipeline statuses are restricted to the requested values', () => {
    assert.deepEqual(Application.STATUSES, [
        'pending',
        'shortlisted',
        'interview',
        'hired',
        'rejected'
    ]);
    assert.equal(Application.schema.path('status').defaultValue, 'pending');
    assert.equal(Application.schema.path('employerNote').options.maxlength, 500);
});

test('employer can update an owned application and email failures do not fail the request', async () => {
    sentEmails.length = 0;
    failEmailDelivery = true;
    await withModelStubs(statusRouteStubs(), async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/applications/${applicationId}/status`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                status: 'shortlisted',
                employerNote: '  Please review <the portfolio>.  '
            })
        });
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.equal(body.status, 'shortlisted');
        assert.equal(body.employerNote, 'Please review <the portfolio>.');
        assert.equal(sentEmails.length, 1);
        assert.equal(sentEmails[0].to, 'candidate@example.test');
        assert.match(sentEmails[0].subject, /Program Coordinator/);
        assert.match(sentEmails[0].html, /&lt;the portfolio&gt;/);
        assert.match(sentEmails[0].html, /Candidate &lt;One&gt;/);
    }));
    failEmailDelivery = false;
});

test('application status endpoint validates status and note and denies non-owners', async () => {
    let updateCount = 0;
    const stubs = statusRouteStubs('507f1f77bcf86cd799439099');
    stubs[1][1].findOneAndUpdate = async () => {
        updateCount += 1;
    };

    await withModelStubs(stubs, async () => withServer(async (baseUrl) => {
        const invalidStatus = await fetch(`${baseUrl}/api/applications/${applicationId}/status`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status: 'offered' })
        });
        assert.equal(invalidStatus.status, 400);

        const invalidNote = await fetch(`${baseUrl}/api/applications/${applicationId}/status`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status: 'hired', employerNote: 'x'.repeat(501) })
        });
        assert.equal(invalidNote.status, 400);

        const forbidden = await fetch(`${baseUrl}/api/applications/${applicationId}/status`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status: 'hired' })
        });
        assert.equal(forbidden.status, 403);
        assert.equal(updateCount, 0);
    }));
});

test('candidate withdrawals remain separate from application pipeline statuses', async () => {
    let update;
    await withModelStubs([
        [Staff, { findById: async (id) => ({ _id: id, role: 'jobseeker' }) }],
        [Application, {
            findOneAndUpdate: async (filter, changes) => {
                assert.equal(filter.applicant, applicantId);
                assert.deepEqual(filter.status, { $nin: ['hired', 'rejected'] });
                update = changes.$set;
                return {
                    _id: applicationId,
                    status: 'pending',
                    withdrawnAt: update.withdrawnAt,
                    toObject() {
                        return {
                            _id: this._id,
                            status: this.status,
                            withdrawnAt: this.withdrawnAt
                        };
                    }
                };
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/applications/${applicationId}/withdraw`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` }
        });
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.equal(body.status, 'withdrawn');
        assert.ok(update.withdrawnAt instanceof Date);
    }));
});
