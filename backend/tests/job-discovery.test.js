const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

const resumeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'jobhire-discovery-resumes-'));
process.env.RESUME_UPLOAD_DIR = resumeDirectory;
process.env.JWT_SECRET = 'job-discovery-test-secret';

const Application = require('../models/Application');
const Job = require('../models/Job');
const JobReport = require('../models/JobReport');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const jobRoutes = require('../routes/jobRoutes');
const { errorHandler } = require('../middleware/errorMiddleware');
const { buildDuplicateQuery, getJobSort } = require('../utils/jobDiscovery');
const {
    JOB_SCHEDULES,
    ACTIVE_JOB_STATUS_FIELDS,
    getScheduledJobFields
} = require('../utils/jobSchedule');

const jobId = '507f1f77bcf86cd799439041';
const employerId = '507f1f77bcf86cd799439042';
const applicantId = '507f1f77bcf86cd799439043';
const organizationId = '507f1f77bcf86cd799439044';

const app = express();
app.use(express.json());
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

function queryResult(value, onSort) {
    return {
        sort(sort) {
            onSort?.(sort);
            return this;
        },
        skip() { return this; },
        limit() { return this; },
        populate() { return this; },
        then(resolve, reject) {
            return Promise.resolve(value).then(resolve, reject);
        }
    };
}

function uploadedResume() {
    const form = new FormData();
    form.set('resume', new Blob(['%PDF-1.7\nresume'], { type: 'application/pdf' }), 'resume.pdf');
    form.set('coverLetter', 'Interested in the opportunity.');
    return form;
}

after(() => {
    fs.rmSync(resumeDirectory, { recursive: true, force: true });
});

test('multi-filter discovery applies text, geography, work, type, salary, sorting, and pagination', async () => {
    let capturedFilter;
    let capturedSort;
    const listedJob = {
        _id: jobId,
        title: 'Teacher',
        openDate: new Date('2026-11-19T00:00:00.000Z'),
        deadline: new Date('2026-12-04T00:00:00.000Z'),
        isFeatured: true,
        companyWebsite: 'https://company.example',
        companyLinkedin: 'https://linkedin.example/company/test',
        companyInstagram: 'https://instagram.example/company',
        companyTiktok: 'https://tiktok.example/@company',
        applicationInstructions: 'Bring identification to the interview.'
    };
    await withModelStubs([
        [Organization, { distinct: async () => [organizationId] }],
        [Job, {
            updateMany: async () => ({ modifiedCount: 0 }),
            countDocuments: async (filter) => {
                capturedFilter = filter;
                return 17;
            },
            find: (filter) => {
                capturedFilter = filter;
                return queryResult([listedJob], (sort) => {
                    capturedSort = sort;
                });
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const params = new URLSearchParams({
            keyword: 'teacher literacy',
            employer: 'Kakuma Learning Center',
            category: 'Education',
            country: 'Kenya',
            county: 'Turkana',
            location: 'Kakuma',
            workMode: 'remote',
            employmentType: 'full-time',
            experienceLevel: 'entry',
            educationLevel: 'diploma',
            salaryMin: '500',
            salaryMax: '2500',
            page: '2',
            limit: '5',
            sort: 'newest'
        });
        const response = await fetch(`${baseUrl}/api/jobs?${params}`);
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.deepEqual(body.pagination, { page: 2, limit: 5, total: 17, totalPages: 4 });
        assert.deepEqual(
            [body.data[0].openDate, body.data[0].deadline, body.data[0].isFeatured],
            ['2026-11-19T00:00:00.000Z', '2026-12-04T00:00:00.000Z', true]
        );
        assert.equal(body.data[0].companyWebsite, listedJob.companyWebsite);
        assert.equal(body.data[0].companyLinkedin, listedJob.companyLinkedin);
        assert.equal(body.data[0].companyInstagram, listedJob.companyInstagram);
        assert.equal(body.data[0].companyTiktok, listedJob.companyTiktok);
        assert.equal(body.data[0].applicationInstructions, listedJob.applicationInstructions);
        assert.deepEqual(capturedSort, { createdAt: -1, _id: -1 });
        const clauses = capturedFilter.$and;
        assert.ok(clauses.some((clause) => clause.$text?.$search === 'teacher literacy'));
        assert.ok(clauses.some((clause) => clause.county === 'Turkana'));
        assert.ok(clauses.some((clause) => clause.employmentType || clause.$or?.some((part) => part.employmentType === 'full-time')));
        assert.ok(clauses.some((clause) => clause.salaryMax?.$gte === 500));
        assert.ok(clauses.some((clause) => clause.salaryMin?.$lte === 2500));
    }));
});

test('job detail includes openDate, deadline, and featured status', async () => {
    const detailJob = {
        _id: jobId,
        status: 'verified',
        openDate: new Date('2026-11-19T00:00:00.000Z'),
        deadline: new Date('2026-12-04T00:00:00.000Z'),
        isFeatured: true,
        companyWebsite: 'https://company.example',
        applicationInstructions: 'Email a portfolio after applying.'
    };
    await withModelStubs([
        [Job, {
            findById: () => ({
                populate: async () => detailJob
            })
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs/${jobId}`);
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.deepEqual(
            [body.openDate, body.deadline, body.isFeatured],
            ['2026-11-19T00:00:00.000Z', '2026-12-04T00:00:00.000Z', true]
        );
        assert.equal(body.companyWebsite, detailJob.companyWebsite);
        assert.equal(body.applicationInstructions, detailJob.applicationInstructions);
    }));
});

test('discovery marks past-deadline listings expired and excludes expired deadlines', async () => {
    let expiryUpdate;
    let publicFilter;
    await withModelStubs([
        [Organization, { distinct: async () => [] }],
        [Job, {
            updateMany: async (filter, update) => {
                expiryUpdate = { filter, update };
                return { modifiedCount: 1 };
            },
            countDocuments: async (filter) => {
                publicFilter = filter;
                return 1;
            },
            find: (filter) => {
                publicFilter = filter;
                return queryResult([{ _id: jobId, title: 'Current vacancy' }]);
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs`);
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.equal(body.pagination.total, 1);
        assert.equal(body.data[0].title, 'Current vacancy');
        assert.ok(expiryUpdate.filter.applicationDeadline.$lt instanceof Date);
        assert.equal(expiryUpdate.update.$set.publicationStatus, 'expired');
        assert.equal(expiryUpdate.update.$set.status, 'expired');
        assert.ok(publicFilter.$and[1].$or.some((clause) => clause.applicationDeadline?.$gte instanceof Date));
    }));
});

test('external vacancies cannot create an in-JobHire application', async () => {
    let applicationCreateCalls = 0;
    await withModelStubs([
        [Staff, { findById: async (id) => ({ _id: id, role: 'jobseeker' }) }],
        [Job, {
            findById: async () => ({
                _id: jobId,
                applicationMethod: 'external',
                applicationUrl: 'https://employer.example/jobs/42',
                publicationStatus: 'published',
                verificationStatus: 'verified'
            })
        }],
        [Application, {
            create: async () => {
                applicationCreateCalls += 1;
                return {};
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: uploadedResume()
        });
        const body = await response.json();

        assert.equal(response.status, 409);
        assert.match(body.message, /cannot be submitted through JobHire/);
        assert.equal(applicationCreateCalls, 0);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);
    }));
});

test('applications enforce openDate and deadline while allowing an open job', async () => {
    let openDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const openingDate = openDate.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    });
    let deadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
    let applicationCreateCalls = 0;
    await withModelStubs([
        [Staff, { findById: async (id) => ({ _id: id, role: 'jobseeker' }) }],
        [Job, {
            findById: async () => ({
                _id: jobId,
                status: 'verified',
                openDate,
                deadline,
                applicationMethod: 'internal'
            })
        }],
        [Application, {
            findOne: async () => null,
            create: async () => {
                applicationCreateCalls += 1;
                return {
                    toObject: () => ({ status: 'submitted' })
                };
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const earlyResponse = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: uploadedResume()
        });
        const earlyBody = await earlyResponse.json();
        assert.equal(earlyResponse.status, 400);
        assert.deepEqual(earlyBody, { message: `Applications open on ${openingDate}.` });
        assert.equal(applicationCreateCalls, 0);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);

        openDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
        deadline = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const expiredResponse = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: uploadedResume()
        });
        const expiredBody = await expiredResponse.json();
        assert.equal(expiredResponse.status, 400);
        assert.deepEqual(expiredBody, {
            message: 'The application deadline for this job has passed.'
        });
        assert.equal(applicationCreateCalls, 0);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);

        openDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
        deadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const openResponse = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: uploadedResume()
        });
        assert.equal(openResponse.status, 201);
        assert.equal(applicationCreateCalls, 1);
    }));
});

test('authenticated users can report an active vacancy once for moderation', async () => {
    let reportData;
    let duplicate = false;
    await withModelStubs([
        [Staff, { findById: async (id) => ({ _id: id, role: 'jobseeker' }) }],
        [Job, {
            findById: () => ({
                populate: async () => ({
                    _id: jobId,
                    status: 'verified'
                })
            })
        }],
        [JobReport, {
            create: async (data) => {
                reportData = data;
                if (duplicate) {
                    throw Object.assign(new Error('duplicate key'), { code: 11000 });
                }
                return { _id: '507f1f77bcf86cd799439045' };
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const firstReport = await fetch(`${baseUrl}/api/jobs/${jobId}/report`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenFor(applicantId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ reason: 'duplicate', details: 'This appears twice.' })
        });
        assert.equal(firstReport.status, 201);
        assert.equal(reportData.reporter, applicantId);
        assert.equal(reportData.reason, 'duplicate');

        duplicate = true;
        const repeatedReport = await fetch(`${baseUrl}/api/jobs/${jobId}/report`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenFor(applicantId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ reason: 'duplicate' })
        });
        assert.equal(repeatedReport.status, 409);
    }));
});

test('new job creation rejects a likely duplicate within the same employer organization', async () => {
    let createCalls = 0;
    let duplicateQuery;
    await withModelStubs([
        [Staff, { findById: async (id) => ({ _id: id, role: 'employer' }) }],
        [Organization, {
            findOne: async () => ({ _id: organizationId, verificationStatus: 'pending' })
        }],
        [Job, {
            findOne: async (filter) => {
                duplicateQuery = filter;
                return { _id: '507f1f77bcf86cd799439046' };
            },
            create: async () => {
                createCalls += 1;
                return {};
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenFor(employerId)}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                title: 'Community Teacher',
                company: 'Kakuma Learning Center',
                location: 'Kakuma 2',
                country: 'Kenya',
                county: 'Turkana',
                settlement: 'Kakuma 2',
                description: 'Support literacy programs',
                applicationMethod: 'internal'
            })
        });

        assert.equal(response.status, 409);
        assert.equal(duplicateQuery.organization, organizationId);
        assert.equal(createCalls, 0);
    }));
});

test('discovery indexes include compound filters, a text index, and external source uniqueness', () => {
    const indexes = Job.schema.indexes();
    assert.ok(indexes.some(([keys]) => keys.title === 'text' && keys.skills === 'text'));
    assert.ok(indexes.some(([keys]) => (
        keys.publicationStatus === 1
        && keys.verificationStatus === 1
        && keys.county === 1
    )));
    assert.ok(indexes.some(([keys, options]) => (
        keys.sourceName === 1 && keys.externalId === 1 && options.unique === true
    )));
    assert.deepEqual(getJobSort('deadline'), { applicationDeadline: 1, createdAt: -1, _id: -1 });
    assert.ok(buildDuplicateQuery({
        title: 'Role',
        company: 'Org',
        location: 'Kakuma',
        applicationMethod: 'internal',
        organization: organizationId
    }).organization);
});

test('job scheduling uses the requested daily opening dates and valid deadlines', () => {
    assert.equal(Job.schema.path('openDate').defaultValue, Date.now);
    assert.equal(Job.schema.path('deadline').instance, 'Date');
    assert.equal(Job.schema.path('isFeatured').defaultValue, false);
    assert.deepEqual(ACTIVE_JOB_STATUS_FIELDS, {
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified'
    });

    assert.deepEqual(JOB_SCHEDULES.map(({
        postedDateStart,
        postedDateEnd,
        openDateStart,
        openDateEnd,
        deadlineStart,
        deadlineEnd
    }) => [
        postedDateStart,
        postedDateEnd,
        openDateStart,
        openDateEnd,
        deadlineStart,
        deadlineEnd
    ]), [
        ['2026-08-01', '2026-11-24', '2026-11-24', '2026-11-24', '2026-12-09', '2027-01-08'],
        ['2026-08-01', '2026-11-24', '2026-11-25', '2026-11-25', '2026-12-10', '2027-01-09'],
        ['2026-08-01', '2026-11-24', '2026-11-26', '2026-11-26', '2026-12-11', '2027-01-10'],
        ['2026-08-01', '2026-11-24', '2026-11-27', '2026-11-27', '2026-12-12', '2027-01-11'],
        ['2026-08-01', '2026-11-24', '2026-11-28', '2026-11-28', '2026-12-13', '2027-01-12'],
        ['2026-08-01', '2026-11-24', '2026-11-29', '2026-11-29', '2026-12-14', '2027-01-13'],
        ['2026-08-01', '2026-11-24', '2026-11-30', '2026-11-30', '2026-12-15', '2027-01-14'],
        ['2026-08-01', '2026-11-24', '2026-12-01', '2026-12-01', '2026-12-16', '2027-01-15']
    ]);

    const jobs = Array.from({ length: 130 }, (_, index) => ({
        scheduleIndex: index % JOB_SCHEDULES.length,
        ...getScheduledJobFields(index)
    }));
    const counts = Array(JOB_SCHEDULES.length).fill(0);
    const tuples = new Set();
    for (const job of jobs) {
        const schedule = JOB_SCHEDULES[job.scheduleIndex];
        const dates = {
            posted: job.createdAt.toISOString().slice(0, 10),
            open: job.openDate.toISOString().slice(0, 10),
            deadline: job.deadline.toISOString().slice(0, 10)
        };
        counts[job.scheduleIndex] += 1;
        assert.ok(dates.posted >= '2026-08-01' && dates.posted <= '2026-11-24');
        assert.ok(dates.open >= schedule.openDateStart && dates.open <= schedule.openDateEnd);
        assert.ok(dates.deadline >= schedule.deadlineStart && dates.deadline <= schedule.deadlineEnd);
        assert.ok(job.createdAt <= job.openDate);
        assert.ok(job.openDate < job.deadline);
        assert.equal(job.isFeatured, schedule.openDateStart === '2026-12-01');
        const daysAfterOpening = (job.deadline - job.openDate) / (24 * 60 * 60 * 1000);
        assert.ok(daysAfterOpening >= 15 && daysAfterOpening <= 45);
        tuples.add(`${dates.posted}|${dates.open}|${dates.deadline}`);
    }

    assert.deepEqual(counts, [17, 17, 16, 16, 16, 16, 16, 16]);
    assert.equal(tuples.size, jobs.length);
    assert.throws(() => getScheduledJobFields(-1), RangeError);
});

