const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, afterEach, test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const resumeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'jobhire-resumes-'));
process.env.RESUME_UPLOAD_DIR = resumeDirectory;
process.env.JWT_SECRET = 'candidate-workflow-test-secret';

const Job = require('../models/Job');
const Staff = require('../models/Staff');
const Application = require('../models/Application');
const jobRoutes = require('../routes/jobRoutes');
const applicationRoutes = require('../routes/applicationRoutes');
const { errorHandler } = require('../middleware/errorMiddleware');

const jobId = '507f1f77bcf86cd799439021';
const applicantId = '507f1f77bcf86cd799439022';
const employerId = '507f1f77bcf86cd799439023';
const otherUserId = '507f1f77bcf86cd799439024';

const app = express();
app.use(express.json());
app.use('/api/jobs', jobRoutes);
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

function candidateStaff() {
    return async (id) => ({ _id: id, role: 'jobseeker' });
}

function resumeForm({
    name = 'resume.pdf',
    type = 'application/pdf',
    contents = '%PDF-1.7\nresume',
    coverLetter = 'I am interested in this role.'
} = {}) {
    const form = new FormData();
    form.set('resume', new Blob([contents], { type }), name);
    form.set('coverLetter', coverLetter);
    return form;
}

function docxArchive() {
    const names = ['[Content_Types].xml', 'word/document.xml'];
    const localRecords = [];
    const centralRecords = [];
    let localOffset = 0;

    for (const name of names) {
        const nameBytes = Buffer.from(name);
        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(nameBytes.length, 26);
        localRecords.push(localHeader, nameBytes);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(nameBytes.length, 28);
        centralHeader.writeUInt32LE(localOffset, 42);
        centralRecords.push(centralHeader, nameBytes);
        localOffset += localHeader.length + nameBytes.length;
    }

    const centralDirectory = Buffer.concat(centralRecords);
    const endRecord = Buffer.alloc(22);
    endRecord.writeUInt32LE(0x06054b50, 0);
    endRecord.writeUInt16LE(names.length, 8);
    endRecord.writeUInt16LE(names.length, 10);
    endRecord.writeUInt32LE(centralDirectory.length, 12);
    endRecord.writeUInt32LE(localOffset, 16);
    return Buffer.concat([...localRecords, centralDirectory, endRecord]);
}

afterEach(() => {
    for (const name of fs.readdirSync(resumeDirectory)) {
        fs.rmSync(path.join(resumeDirectory, name), { force: true });
    }
});

after(() => {
    fs.rmSync(resumeDirectory, { recursive: true, force: true });
});

test('resume upload accepts PDF, stores it privately, and creates the application', async () => {
    let created;
    await withModelStubs([
        [Staff, { findById: candidateStaff() }],
        [Job, { findById: async () => ({ _id: jobId, status: 'verified' }) }],
        [Application, {
            findOne: async () => null,
            create: async (data) => {
                created = data;
                return data;
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm()
        });
        const body = await response.json();

        assert.equal(response.status, 201);
        assert.equal(body.status, 'submitted');
        assert.equal(body.coverLetter, 'I am interested in this role.');
        assert.equal(Object.hasOwn(body, 'resumeStorageKey'), false);
        assert.match(body.resumeUrl, /^\/api\/applications\/[0-9a-f]+\/resume$/);
        assert.equal(created.applicant, applicantId);
        assert.equal(fs.existsSync(path.join(resumeDirectory, created.resumeStorageKey)), true);

        const docxResponse = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm({
                name: 'resume.docx',
                type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                contents: docxArchive()
            })
        });
        const docxBody = await docxResponse.json();
        assert.equal(docxResponse.status, 201);
        assert.equal(docxBody.status, 'submitted');
        assert.equal(fs.existsSync(path.join(resumeDirectory, created.resumeStorageKey)), true);
    }));
});

test('resume upload rejects disallowed types and mismatched file contents', async () => {
    await withModelStubs([
        [Staff, { findById: candidateStaff() }]
    ], async () => withServer(async (baseUrl) => {
        const invalidExtension = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm({ name: 'resume.txt', type: 'text/plain', contents: 'not a resume' })
        });
        assert.equal(invalidExtension.status, 400);

        const invalidSignature = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm({ contents: 'not really a PDF' })
        });
        assert.equal(invalidSignature.status, 400);

        const invalidDocx = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm({
                name: 'resume.docx',
                type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                contents: 'PK\x03\x04not a Word document'
            })
        });
        assert.equal(invalidDocx.status, 400);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);
    }));
});

test('resume upload enforces the 5 MB limit', async () => {
    await withModelStubs([
        [Staff, { findById: candidateStaff() }]
    ], async () => withServer(async (baseUrl) => {
        const oversizedResume = Buffer.alloc(5 * 1024 * 1024 + 1, 0x41);
        Buffer.from('%PDF-').copy(oversizedResume);
        const response = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm({ contents: oversizedResume })
        });

        assert.equal(response.status, 413);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);
    }));
});

test('duplicate applications are rejected before create and a racing unique-index conflict is handled', async () => {
    const duplicateError = Object.assign(new Error('duplicate key'), { code: 11000 });
    let createCalls = 0;
    await withModelStubs([
        [Staff, { findById: candidateStaff() }],
        [Job, { findById: async () => ({ _id: jobId, status: 'verified' }) }],
        [Application, {
            findOne: async () => ({ _id: '507f1f77bcf86cd799439026' }),
            create: async () => {
                createCalls += 1;
                throw new Error('Create should not run for an existing application');
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm()
        });

        assert.equal(response.status, 409);
        assert.equal(createCalls, 0);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);
    }));

    await withModelStubs([
        [Staff, { findById: candidateStaff() }],
        [Job, { findById: async () => ({ _id: jobId, status: 'verified' }) }],
        [Application, {
            findOne: async () => null,
            create: async () => {
                createCalls += 1;
                throw duplicateError;
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/jobs/${jobId}/apply`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` },
            body: resumeForm()
        });

        assert.equal(response.status, 409);
        assert.equal(createCalls, 1);
        assert.deepEqual(fs.readdirSync(resumeDirectory), []);
    }));

    const compoundUniqueIndex = Application.schema.indexes().some(([keys, options]) => (
        keys.job === 1 && keys.applicant === 1 && options.unique === true
    ));
    assert.equal(compoundUniqueIndex, true);
});

test('only the applicant or the job owner can download an application resume', async () => {
    const storageKey = 'deadbeef-0000-0000-0000-000000000001.pdf';
    const resumeContent = '%PDF-1.7\nprivate resume';
    fs.writeFileSync(path.join(resumeDirectory, storageKey), resumeContent);
    const application = {
        _id: '507f1f77bcf86cd799439025',
        applicant: new mongoose.Types.ObjectId(applicantId),
        job: { postedBy: new mongoose.Types.ObjectId(employerId) },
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
        const denied = await fetch(`${baseUrl}/api/applications/${application._id}/resume`, {
            headers: { Authorization: `Bearer ${tokenFor(otherUserId)}` }
        });
        assert.equal(denied.status, 403);

        const applicantDownload = await fetch(`${baseUrl}/api/applications/${application._id}/resume`, {
            headers: { Authorization: `Bearer ${tokenFor(applicantId)}` }
        });
        assert.equal(applicantDownload.status, 200);
        assert.equal(await applicantDownload.text(), resumeContent);

        const employerDownload = await fetch(`${baseUrl}/api/applications/${application._id}/resume`, {
            headers: { Authorization: `Bearer ${tokenFor(employerId)}` }
        });
        assert.equal(employerDownload.status, 200);
        assert.equal(await employerDownload.text(), resumeContent);
    }));
});
