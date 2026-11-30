const Application = require('../../models/Application');
const Job = require('../../models/Job');
const JobReport = require('../../models/JobReport');
const Organization = require('../../models/Organization');
const Staff = require('../../models/Staff');

async function getPlatformStatistics() {
    const [
        totalUsers,
        jobSeekers,
        employers,
        verifiedOrganizations,
        pendingOrganizations,
        publishedJobs,
        pendingJobs,
        expiredJobs,
        internalJobs,
        externalJobs,
        totalApplications,
        openReports
    ] = await Promise.all([
        Staff.countDocuments({}),
        Staff.countDocuments({ role: { $in: ['jobseeker', 'student'] } }),
        Staff.countDocuments({ role: 'employer' }),
        Organization.countDocuments({ verificationStatus: 'verified' }),
        Organization.countDocuments({ verificationStatus: 'pending' }),
        Job.countDocuments({ $or: [{ publicationStatus: 'published' }, { publicationStatus: { $exists: false }, status: 'verified' }] }),
        Job.countDocuments({ $or: [{ publicationStatus: 'pending' }, { publicationStatus: { $exists: false }, status: 'pending' }] }),
        Job.countDocuments({ $or: [{ publicationStatus: 'expired' }, { publicationStatus: { $exists: false }, status: 'expired' }] }),
        Job.countDocuments({
            $or: [
                { applicationMethod: 'internal' },
                {
                    applicationMethod: { $exists: false },
                    $or: [{ applicationUrl: { $exists: false } }, { applicationUrl: null }, { applicationUrl: '' }]
                }
            ]
        }),
        Job.countDocuments({
            $or: [
                { applicationMethod: 'external' },
                { applicationMethod: { $exists: false }, applicationUrl: { $nin: [null, ''] } }
            ]
        }),
        Application.countDocuments({}),
        JobReport.countDocuments({ status: 'pending' })
    ]);
    return {
        totalUsers,
        jobSeekers,
        employers,
        verifiedOrganizations,
        pendingOrganizations,
        publishedJobs,
        pendingJobs,
        expiredJobs,
        internalJobs,
        externalJobs,
        totalApplications,
        openReports
    };
}

async function getPendingModerationQueue() {
    const [organizations, jobs, reports] = await Promise.all([
        Organization.find({ verificationStatus: 'pending' })
            .select('name type owner createdAt')
            .sort({ createdAt: -1 })
            .limit(50),
        Job.find({
            $or: [
                { publicationStatus: 'pending' },
                { publicationStatus: { $exists: false }, status: 'pending' }
            ]
        })
            .select('title company location postedBy createdAt')
            .sort({ createdAt: -1 })
            .limit(50),
        JobReport.find({ status: 'pending' })
            .select('job reporter reason details createdAt')
            .sort({ createdAt: -1 })
            .limit(50)
    ]);
    return { organizations, jobs, reports };
}

module.exports = { getPlatformStatistics, getPendingModerationQueue };
