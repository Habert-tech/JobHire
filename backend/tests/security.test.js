const assert = require('node:assert/strict');
const test = require('node:test');
const Staff = require('../models/Staff');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const { authorizeRoles } = require('../middleware/authMiddleware');
const jobController = require('../controllers/jobController');

const userId = '507f1f77bcf86cd799439011';
const otherUserId = '507f1f77bcf86cd799439012';

function createResponse() {
    return {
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
}

test('role names are supported without rejecting legacy stored roles', async () => {
    assert.deepEqual(Staff.ROLES, {
        JOBSEEKER: 'jobseeker',
        EMPLOYER: 'employer',
        ADMIN: 'admin'
    });
    assert.equal(Staff.schema.path('role').enumValues.length, 0);
    await new Staff({ email: 'legacy@example.test', role: 'student' }).validate();
    await new Staff({ email: 'legacy@example.test', role: 'staff' }).validate();
    assert.equal(new Staff({ email: 'new@example.test' }).role, Staff.ROLES.JOBSEEKER);
    assert.equal(Staff.normalizeRole(' student '), Staff.ROLES.JOBSEEKER);
    assert.equal(Staff.normalizeRole(' candidate '), Staff.ROLES.JOBSEEKER);
    assert.equal(Staff.normalizeRole(' RECRUITER '), Staff.ROLES.EMPLOYER);
});

test('authorizeRoles checks the current database role, not a token role claim', async () => {
    const originalFindById = Staff.findById;
    Staff.findById = async () => ({ _id: userId, role: 'jobseeker' });

    try {
        const req = { user: { id: userId, role: 'admin' } };
        const res = createResponse();
        let nextCalled = false;

        await authorizeRoles(Staff.ROLES.EMPLOYER, Staff.ROLES.ADMIN)(
            req,
            res,
            () => { nextCalled = true; }
        );

        assert.equal(res.statusCode, 403);
        assert.equal(nextCalled, false);
    } finally {
        Staff.findById = originalFindById;
    }
});

test('authorizeRoles loads and attaches the authorized legacy-independent account', async () => {
    const originalFindById = Staff.findById;
    const account = { _id: userId, role: 'employer' };
    Staff.findById = async () => account;

    try {
        const req = { user: { id: userId } };
        let nextCalled = false;

        await authorizeRoles(Staff.ROLES.EMPLOYER)(
            req,
            createResponse(),
            () => { nextCalled = true; }
        );

        assert.equal(nextCalled, true);
        assert.equal(req.user, account);
    } finally {
        Staff.findById = originalFindById;
    }
});

test('authorizeRoles accepts legacy recruiter accounts as employers', async () => {
    const originalFindById = Staff.findById;
    const account = { _id: userId, role: 'recruiter' };
    Staff.findById = async () => account;

    try {
        const req = { user: { id: userId } };
        let nextCalled = false;

        await authorizeRoles(Staff.ROLES.EMPLOYER)(
            req,
            createResponse(),
            () => { nextCalled = true; }
        );

        assert.equal(nextCalled, true);
        assert.equal(req.user, account);
    } finally {
        Staff.findById = originalFindById;
    }
});

test('employer job creation sets ownership and cannot self-approve', async () => {
    const originalCreate = Job.create;
    const originalJobFindOne = Job.findOne;
    const originalFindOne = Organization.findOne;
    let createdJob;
    Job.create = async (data) => {
        createdJob = data;
        return data;
    };
    Job.findOne = async () => null;
    Organization.findOne = async () => ({
        _id: '507f1f77bcf86cd799439014',
        verificationStatus: 'pending'
    });

    try {
        const publishRes = createResponse();
        await jobController.createJob({
            user: { _id: userId, role: 'employer' },
            body: {
                title: 'Field Coordinator',
                company: 'Community Organization',
                location: 'Kakuma',
                description: 'Support field work',
                status: 'verified'
            }
        }, publishRes, (error) => { throw error; });

        assert.equal(publishRes.statusCode, 409);

        const res = createResponse();
        await jobController.createJob({
            user: { _id: userId, role: 'employer' },
            body: {
                title: 'Field Coordinator',
                company: 'Community Organization',
                location: 'Kakuma',
                description: 'Support field work',
                postedBy: otherUserId,
                publicationStatus: 'draft',
                verificationStatus: 'verified'
            }
        }, res, (error) => { throw error; });

        assert.equal(res.statusCode, 201);
        assert.equal(createdJob.postedBy, userId);
        assert.equal(createdJob.organization, '507f1f77bcf86cd799439014');
        assert.equal(createdJob.publicationStatus, 'draft');
        assert.equal(createdJob.verificationStatus, 'pending');
    } finally {
        Job.create = originalCreate;
        Job.findOne = originalJobFindOne;
        Organization.findOne = originalFindOne;
    }
});

test('employer updates are owner-scoped and cannot set verification status', async () => {
    const originalFindOne = Job.findOne;
    const originalFindOneAndUpdate = Job.findOneAndUpdate;
    let captured;
    Job.findOne = async (filter) => ({
        _id: filter._id,
        postedBy: userId,
        publicationStatus: 'draft',
        verificationStatus: 'pending'
    });
    Job.findOneAndUpdate = async (filter, updates, options) => {
        captured = { filter, updates, options };
        return { _id: '507f1f77bcf86cd799439013', ...updates };
    };

    try {
        const res = createResponse();
        await jobController.updateJob({
            params: { id: '507f1f77bcf86cd799439013' },
            user: { _id: userId, role: 'employer' },
            body: {
                title: 'Updated role',
                verificationStatus: 'verified',
                postedBy: otherUserId
            }
        }, res, (error) => { throw error; });

        assert.equal(res.statusCode, 200);
        assert.equal(captured.filter.postedBy, userId);
        assert.equal(captured.updates.title, 'Updated role');
        assert.equal(Object.hasOwn(captured.updates, 'verificationStatus'), false);
        assert.equal(Object.hasOwn(captured.updates, 'status'), false);
        assert.equal(Object.hasOwn(captured.updates, 'postedBy'), false);
        assert.deepEqual(captured.options, { returnDocument: 'after', runValidators: true });
    } finally {
        Job.findOne = originalFindOne;
        Job.findOneAndUpdate = originalFindOneAndUpdate;
    }
});

test('admins can update moderation status and delete jobs across owners', async () => {
    const originalFindOne = Job.findOne;
    const originalFindOneAndUpdate = Job.findOneAndUpdate;
    const originalFindOneAndDelete = Job.findOneAndDelete;
    let updateCaptured;
    let deleteCaptured;
    Job.findOne = async (filter) => ({ _id: filter._id, status: 'pending' });
    Job.findOneAndUpdate = async (filter, updates) => {
        updateCaptured = { filter, updates };
        return { _id: filter._id, ...updates };
    };
    Job.findOneAndDelete = async (filter) => {
        deleteCaptured = filter;
        return { _id: filter._id };
    };

    try {
        const id = '507f1f77bcf86cd799439013';
        const req = { params: { id }, user: { _id: userId, role: 'admin' } };
        const updateRes = createResponse();
        await jobController.updateJob({
            ...req,
            body: { status: 'verified', postedBy: otherUserId }
        }, updateRes, (error) => { throw error; });
        const deleteRes = createResponse();
        await jobController.deleteJob(req, deleteRes, (error) => { throw error; });

        assert.equal(updateRes.statusCode, 200);
        assert.deepEqual(updateCaptured, {
            filter: { _id: id },
            updates: {
                publicationStatus: 'published',
                verificationStatus: 'verified',
                status: 'verified'
            }
        });
        assert.equal(deleteRes.statusCode, 200);
        assert.deepEqual(deleteCaptured, { _id: id });
    } finally {
        Job.findOne = originalFindOne;
        Job.findOneAndUpdate = originalFindOneAndUpdate;
        Job.findOneAndDelete = originalFindOneAndDelete;
    }
});

test('an employer cannot update or delete another employer job', async () => {
    const originalFindOne = Job.findOne;
    const originalFindOneAndUpdate = Job.findOneAndUpdate;
    const originalFindOneAndDelete = Job.findOneAndDelete;
    const capturedFilters = [];
    Job.findOne = async (filter) => {
        capturedFilters.push(filter);
        return null;
    };
    Job.findOneAndUpdate = async () => {
        assert.fail('An unowned job must not be updated');
    };
    Job.findOneAndDelete = async (filter) => {
        capturedFilters.push(filter);
        return null;
    };

    try {
        const req = {
            params: { id: '507f1f77bcf86cd799439013' },
            user: { _id: userId, role: 'employer' }
        };
        const updateRes = createResponse();
        await jobController.updateJob({ ...req, body: { title: 'Attempted takeover' } }, updateRes, () => {});
        const deleteRes = createResponse();
        await jobController.deleteJob(req, deleteRes, () => {});

        assert.equal(updateRes.statusCode, 404);
        assert.equal(deleteRes.statusCode, 404);
        assert.equal(capturedFilters.length, 2);
        assert.ok(capturedFilters.every((filter) => filter.postedBy === userId));
    } finally {
        Job.findOne = originalFindOne;
        Job.findOneAndUpdate = originalFindOneAndUpdate;
        Job.findOneAndDelete = originalFindOneAndDelete;
    }
});
