const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'admin-governance-test-secret';

const AuditLog = require('../models/AuditLog');
const Application = require('../models/Application');
const Job = require('../models/Job');
const JobReport = require('../models/JobReport');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const adminRoutes = require('../routes/adminRoutes');
const { errorHandler } = require('../middleware/errorMiddleware');

const adminId = '507f1f77bcf86cd799439041';
const organizationId = '507f1f77bcf86cd799439042';
const jobId = '507f1f77bcf86cd799439043';
const otherUserId = '507f1f77bcf86cd799439044';
const reportId = '507f1f77bcf86cd799439045';

const app = express();
app.use(express.json());
app.use('/api/admin', adminRoutes);
app.use(errorHandler);

function tokenFor(id) {
    return jwt.sign({ id }, process.env.JWT_SECRET);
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

function authHeaders(id) {
    return { Authorization: `Bearer ${tokenFor(id)}` };
}

async function patchJson(baseUrl, path, body, id = adminId) {
    return fetch(`${baseUrl}/api/admin/${path}`, {
        method: 'PATCH',
        headers: { ...authHeaders(id), 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
}

test('admin endpoints reject non-admin and suspended accounts', async () => {
    await withModelStubs([
        [Staff, {
            findById: async (id) => ({
                _id: id,
                role: id === otherUserId ? 'jobseeker' : 'admin',
                accountStatus: 'active'
            })
        }]
    ], async () => withServer(async (baseUrl) => {
        const nonAdmin = await fetch(`${baseUrl}/api/admin/stats`, {
            headers: authHeaders(otherUserId)
        });
        assert.equal(nonAdmin.status, 403);

        Staff.findById = async (id) => ({ _id: id, role: 'admin', accountStatus: 'suspended' });
        const suspended = await fetch(`${baseUrl}/api/admin/stats`, {
            headers: authHeaders(adminId)
        });
        assert.equal(suspended.status, 403);
        assert.equal((await suspended.json()).message, 'Account suspended');
    }));
});

test('admin stats return database counts across current and legacy job records', async () => {
    let jobCount = 0;
    await withModelStubs([
        [Staff, {
            findById: async (id) => ({ _id: id, role: 'admin', accountStatus: 'active' }),
            countDocuments: async (filter) => (
                filter.role?.$in ? 4 : filter.role ? 3 : 20
            )
        }],
        [Organization, {
            countDocuments: async ({ verificationStatus }) => verificationStatus === 'verified' ? 2 : 5
        }],
        [Job, {
            countDocuments: async () => [8, 6, 1, 7, 9][jobCount++]
        }],
        [Application, { countDocuments: async () => 10 }],
        [JobReport, { countDocuments: async () => 11 }]
    ], async () => withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/admin/stats`, {
            headers: authHeaders(adminId)
        });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            totalUsers: 20,
            jobSeekers: 4,
            employers: 3,
            verifiedOrganizations: 2,
            pendingOrganizations: 5,
            publishedJobs: 8,
            pendingJobs: 6,
            expiredJobs: 1,
            internalJobs: 7,
            externalJobs: 9,
            totalApplications: 10,
            openReports: 11
        });
    }));
});

test('each organization, job, user, and report moderation action writes its audit record', async () => {
    const auditEntries = [];
    const organizationUpdates = [];
    const jobUpdates = [];
    const userUpdates = [];
    const reportUpdates = [];
    const adminAccount = { _id: adminId, role: 'admin', accountStatus: 'active' };

    await withModelStubs([
        [Staff, {
            findById: async () => adminAccount,
            findByIdAndUpdate: (id, update) => {
                userUpdates.push({ id, update });
                return {
                    select: async () => ({
                        _id: id,
                        role: 'jobseeker',
                        accountStatus: update.$set.accountStatus
                    })
                };
            }
        }],
        [Organization, {
            findByIdAndUpdate: async (id, update) => {
                organizationUpdates.push({ id, update });
                return { _id: id, verificationStatus: update.$set.verificationStatus };
            }
        }],
        [Job, {
            findByIdAndUpdate: async (id, update) => {
                jobUpdates.push({ id, update });
                return { _id: id, ...update.$set };
            }
        }],
        [JobReport, {
            findByIdAndUpdate: async (id, update) => {
                reportUpdates.push({ id, update });
                return { _id: id, ...update.$set };
            }
        }],
        [AuditLog, {
            create: async (entry) => {
                auditEntries.push(entry);
                return entry;
            }
        }]
    ], async () => withServer(async (baseUrl) => {
        for (const status of ['verified', 'rejected', 'suspended']) {
            const response = await patchJson(baseUrl, `organizations/${organizationId}/verify`, {
                status,
                reason: status === 'verified' ? '' : `Organization ${status}`
            });
            assert.equal(response.status, 200);
        }
        for (const action of ['approve', 'reject', 'close']) {
            const response = await patchJson(baseUrl, `jobs/${jobId}/moderate`, {
                action,
                reason: action === 'reject' ? 'Vacancy is misleading' : ''
            });
            assert.equal(response.status, 200);
        }
        for (const accountStatus of ['suspended', 'active']) {
            const response = await patchJson(baseUrl, `users/${otherUserId}/status`, {
                accountStatus,
                reason: accountStatus === 'suspended' ? 'Policy violation' : ''
            });
            assert.equal(response.status, 200);
        }
        for (const status of ['reviewed', 'dismissed', 'actioned']) {
            const response = await patchJson(baseUrl, `reports/${reportId}`, {
                status,
                reason: `Report ${status}`
            });
            assert.equal(response.status, 200);
        }

        assert.deepEqual(organizationUpdates.map(({ update }) => update.$set.verificationStatus), [
            'verified', 'rejected', 'suspended'
        ]);
        assert.deepEqual(jobUpdates.map(({ update }) => update.$set.publicationStatus), [
            'published', 'rejected', 'closed'
        ]);
        assert.deepEqual(userUpdates.map(({ update }) => update.$set.accountStatus), [
            'suspended', 'active'
        ]);
        assert.deepEqual(reportUpdates.map(({ update }) => update.$set.status), [
            'reviewed', 'dismissed', 'actioned'
        ]);
        assert.deepEqual(auditEntries.map(({ action }) => action), [
            'VERIFY_ORGANIZATION',
            'REJECT_ORGANIZATION',
            'SUSPEND_ORGANIZATION',
            'APPROVE_JOB',
            'REJECT_JOB',
            'CLOSE_JOB',
            'SUSPEND_USER',
            'REACTIVATE_USER',
            'RESOLVE_REPORT',
            'RESOLVE_REPORT',
            'RESOLVE_REPORT'
        ]);
        assert.ok(auditEntries.every((entry) => entry.actor === adminId && entry.targetId));

        const selfSuspend = await patchJson(baseUrl, `users/${adminId}/status`, {
            accountStatus: 'suspended',
            reason: 'Self suspend'
        });
        assert.equal(selfSuspend.status, 400);
        assert.equal(auditEntries.length, 11);
    }));
});
