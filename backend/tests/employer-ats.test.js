const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

const resumeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'jobhire-employer-resumes-'));
process.env.RESUME_UPLOAD_DIR = resumeDirectory;
process.env.JWT_SECRET = 'employer-ats-test-secret';

const Application = require('../models/Application');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const employerRoutes = require('../routes/employerRoutes');
const applicationRoutes = require('../routes/applicationRoutes');
const jobRoutes = require('../routes/jobRoutes');
const { errorHandler } = require('../middleware/errorMiddleware');
const { getPublicationStatus, getVerificationStatus, isPublicJob } = require('../utils/jobLifecycle');

const jobId = '507f1f77bcf86cd799439031';
const applicationId = '507f1f77bcf86cd799439032';
const employerId = '507f1f77bcf86cd799439033';
const otherEmployerId = '507f1f77bcf86cd799439034';
const applicantId = '507f1f77bcf86cd799439035';

const app = express();
app.use(express.json());
app.use('/api/employer', employerRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/jobs', jobRoutes);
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

function employerStaff() {
    return async (id) => ({ _id: id, role: 'employer' });
}

function employerQueryResult(value) {
    return {
        populate() { return this; },
        select() { return Promise.resolve(value); }
    };
}

after(() => {
    fs.rmSync(resumeDirectory, { recursive: true, force: true });
});

test('employers create organizations as pending and cannot submit verification fields', async () => {
    let created;
    await withModelStubs([
        [Staff, { findById: employerStaff() }],
        [Organization, {
            findOne: async () => null,
            create: async (data) => {
                created = data;
                return data;
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/employer/organization`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                owner: otherEmployerId,
                name: 'Kakuma Learning Center',
                type: 'NGO',
                verificationStatus: 'verified'
            })
        });
        const body = await response.json();

        assert.equal(response.status, 201);
        assert.equal(created.owner, employerId);
        assert.equal(created.verificationStatus, 'pending');
        assert.equal(body.verificationStatus, 'pending');
    }));
});

test('legacy verified seed jobs remain public while unverified publication states stay hidden', async () => {
    const jobs = [
        { _id: 'legacy', status: 'verified' },
        { _id: 'draft', publicationStatus: 'draft', verificationStatus: 'pending' },
        {
            _id: 'unverified-organization',
            publicationStatus: 'published',
            verificationStatus: 'verified',
            organization: { verificationStatus: 'pending' }
        },
        {
            _id: 'approved',
            publicationStatus: 'published',
            verificationStatus: 'verified',
            organization: { verificationStatus: 'verified' }
        }
    ];
    await withModelStubs([
        [Organization, {
            distinct: async () => ['verified-organization']
        }],
        [Job, {
            updateMany: async () => ({ modifiedCount: 0 }),
            countDocuments: async (filter) => {
                assert.equal(filter.$and.length, 3);
                return 2;
            },
            find: (filter) => {
                assert.equal(filter.$and.length, 3);
                assert.equal(filter.$and[0].$or.length, 2);
                const publicJobs = [jobs[0], jobs[3]];
                return {
                    sort() { return this; },
                    skip() { return this; },
                    limit() { return this; },
                    populate() { return this; },
                    then(resolve, reject) {
                        return Promise.resolve(publicJobs).then(resolve, reject);
                    }
                };
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs`);
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.deepEqual(body.data.map((job) => job._id), ['legacy', 'approved']);
        assert.deepEqual(body.pagination, {
            page: 1,
            limit: 12,
            total: 2,
            totalPages: 1
        });
        assert.equal(getPublicationStatus(jobs[0]), 'published');
        assert.equal(getVerificationStatus(jobs[0]), 'verified');
        assert.equal(isPublicJob(jobs[1]), false);
    }));
});

test('employer applicant listing is owner-scoped and populates candidate details', async () => {
    let applicationQueryCount = 0;
    await withModelStubs([
        [Staff, { findById: employerStaff() }],
        [Job, {
            findOne: async (filter) => (
                filter.postedBy === employerId ? { _id: jobId } : null
            )
        }],
        [Application, {
            find: (filter) => {
                applicationQueryCount += 1;
                assert.equal(String(filter.job), jobId);
                assert.equal(filter.status, 'shortlisted');
                return {
                    populate(pathName, selection) {
                        assert.equal(pathName, 'applicant');
                        assert.match(selection, /skills/);
                        for (const field of [
                            'linkedinUrl',
                            'portfolioUrl',
                            'tiktokUrl',
                            'instagramUrl',
                            'youtubeUrl',
                            'furtherInfo'
                        ]) {
                            assert.match(selection, new RegExp(`\\b${field}\\b`));
                        }
                        return this;
                    },
                    select(selection) {
                        assert.equal(selection, '+recruiterNotes');
                        return this;
                    },
                    sort: async () => [{
                        _id: applicationId,
                        recruiterNotes: 'Private note',
                        applicant: {
                            linkedinUrl: 'https://linkedin.example/in/candidate',
                            furtherInfo: 'Available to relocate.'
                        }
                    }]
                };
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const denied = await fetch(
            `${baseUrl}/api/employer/jobs/${jobId}/applications`,
            { headers: { Authorization: `Bearer ${tokenFor(otherEmployerId)}` } }
        );
        assert.equal(denied.status, 404);
        assert.equal(applicationQueryCount, 0);

        const allowed = await fetch(
            `${baseUrl}/api/employer/jobs/${jobId}/applications?status=shortlisted`,
            { headers: { Authorization: `Bearer ${tokenFor(employerId)}` } }
        );
        assert.equal(allowed.status, 200);
        const applications = await allowed.json();
        assert.equal(applications[0].recruiterNotes, 'Private note');
        assert.equal(applications[0].applicant.linkedinUrl, 'https://linkedin.example/in/candidate');
        assert.equal(applications[0].applicant.furtherInfo, 'Available to relocate.');
        assert.equal(applicationQueryCount, 1);
    }));
});

test('only the employer who owns the job can download a candidate CV', async () => {
    const storageKey = 'deadbeef-0000-0000-0000-000000000003.pdf';
    const resumeContent = '%PDF-1.7\nprivate candidate resume';
    fs.writeFileSync(path.join(resumeDirectory, storageKey), resumeContent);
    const application = {
        _id: applicationId,
        applicant: applicantId,
        job: { postedBy: employerId },
        resumeStorageKey: storageKey
    };

    await withModelStubs([
        [Staff, {
            findById: (id) => ({
                select: async () => ({ _id: id, role: 'employer' })
            })
        }],
        [Application, {
            findById: () => ({
                populate() { return this; },
                select: async () => application
            })
        }]
    ], async () => withServer(async (baseUrl) => {
        const denied = await fetch(`${baseUrl}/api/applications/${applicationId}/resume`, {
            headers: { Authorization: `Bearer ${tokenFor(otherEmployerId)}` }
        });
        assert.equal(denied.status, 403);

        const deniedPreview = await fetch(
            `${baseUrl}/api/applications/${applicationId}/resume?preview=true`,
            { headers: { Authorization: `Bearer ${tokenFor(otherEmployerId)}` } }
        );
        assert.equal(deniedPreview.status, 403);

        const preview = await fetch(
            `${baseUrl}/api/applications/${applicationId}/resume?preview=true`,
            { headers: { Authorization: `Bearer ${tokenFor(employerId)}` } }
        );
        assert.equal(preview.status, 200);
        assert.match(preview.headers.get('content-type'), /application\/pdf/);
        assert.match(preview.headers.get('content-disposition'), /^inline;/);
        assert.equal(await preview.text(), resumeContent);

        const allowed = await fetch(`${baseUrl}/api/applications/${applicationId}/resume`, {
            headers: { Authorization: `Bearer ${tokenFor(employerId)}` }
        });
        assert.equal(allowed.status, 200);
        assert.equal(await allowed.text(), resumeContent);
    }));
});

test('employers can update their own application status, private notes, and interview schedule only', async () => {
    const application = { _id: applicationId, job: jobId, status: 'submitted' };
    let persistedUpdate;
    const stubs = [
        [Staff, { findById: employerStaff() }],
        [Application, {
            findById: async () => application,
            findOneAndUpdate: (filter, update) => {
                assert.deepEqual(filter, { _id: applicationId, job: jobId });
                persistedUpdate = update.$set;
                return employerQueryResult({
                    ...application,
                    ...update.$set,
                    applicant: { name: 'Candidate One', skills: ['teaching'] }
                });
            }
        }],
        [Job, {
            findOne: async (filter) => (
                filter.postedBy === employerId ? { _id: jobId } : null
            )
        }]
    ];

    await withModelStubs(stubs, async () => withServer(async (baseUrl) => {
        const denied = await fetch(`${baseUrl}/api/employer/applications/${applicationId}`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${tokenFor(otherEmployerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ recruiterNotes: 'Unauthorized access' })
        });
        assert.equal(denied.status, 404);

        const allowed = await fetch(`${baseUrl}/api/employer/applications/${applicationId}`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                status: 'interview',
                recruiterNotes: 'Private hiring notes',
                interview: {
                    date: '2030-07-14',
                    time: '10:30',
                    type: 'video',
                    locationOrLink: 'https://meet.example.test/room',
                    instructions: 'Join five minutes early'
                },
                applicant: otherEmployerId
            })
        });
        const body = await allowed.json();

        assert.equal(allowed.status, 200);
        assert.equal(body.status, 'interview');
        assert.equal(body.recruiterNotes, 'Private hiring notes');
        assert.equal(body.interview.type, 'video');
        assert.equal(persistedUpdate.status, 'interview');
        assert.equal(persistedUpdate.interview.time, '10:30');
        assert.equal(Object.hasOwn(persistedUpdate, 'applicant'), false);
    }));
});

test('new employer jobs remain unpublished until both job and organization verification', async () => {
    let createCalls = 0;
    await withModelStubs([
        [Staff, { findById: employerStaff() }],
        [Organization, {
            findOne: async () => ({
                _id: '507f1f77bcf86cd799439036',
                verificationStatus: 'verified'
            })
        }],
        [Job, {
            create: async () => {
                createCalls += 1;
                return {};
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/employer/jobs`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                title: 'Field Officer',
                company: 'Community Organization',
                location: 'Kakuma',
                description: 'Support local programs',
                publicationStatus: 'published',
                verificationStatus: 'verified'
            })
        });
        assert.equal(response.status, 409);
        assert.equal(createCalls, 0);
    }));
});

