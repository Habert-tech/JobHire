const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const Job = require('../models/Job');
const Organization = require('../models/Organization');
const Staff = require('../models/Staff');
const {
    ACTIVE_JOB_STATUS_FIELDS,
    getScheduledJobFields
} = require('../utils/jobSchedule');
const { getJobRequirements } = require('../utils/jobRequirements');
const {
    EMPLOYMENT_TYPES,
    EMPLOYMENT_TYPE_LABELS,
    JOB_TYPE_VALUES,
    VOLUNTEER_SEED_JOBS,
    getEmploymentTypeForJob
} = require('../utils/jobEmploymentTypes');

function missingValueConditions(field) {
    return [
        { [field]: { $exists: false } },
        { [field]: null },
        { [field]: { $regex: /^\s*$/ } }
    ];
}

function isMissing(value) {
    return typeof value !== 'string' || value.trim() === '';
}

function getBackfilledEmploymentType(job) {
    const storedType = typeof job.employmentType === 'string'
        ? job.employmentType.trim().toLowerCase()
        : '';
    const storedJobType = typeof job.jobType === 'string' ? job.jobType.trim().toLowerCase() : '';
    const roleTitle = String(job.title || '');
    if (
        storedType === 'apprenticeship'
        || storedJobType === 'apprenticeship'
        || /\bapprentice(ship)?\b/i.test(roleTitle)
    ) {
        return /\b(intern|trainee)\b/i.test(roleTitle) ? 'internship' : 'temporary';
    }

    const canonicalType = Object.entries(EMPLOYMENT_TYPE_LABELS)
        .find(([value, label]) => value === storedType || label.toLowerCase() === storedType)?.[0];
    return canonicalType || getEmploymentTypeForJob(job);
}

async function ensureVolunteerSeedJobs(jobCount) {
    let volunteerCount = await Job.collection.countDocuments({ employmentType: 'volunteer' });
    let insertedCount = 0;
    let scheduleIndex = jobCount;
    const staff = await Staff.findOne().sort({ _id: 1 });

    for (const volunteerJob of VOLUNTEER_SEED_JOBS) {
        if (volunteerCount >= 2) {
            break;
        }

        const existingJob = await Job.collection.findOne({
            title: volunteerJob.title,
            company: volunteerJob.company,
            location: volunteerJob.location
        });
        if (existingJob) {
            continue;
        }

        const schedule = getScheduledJobFields(scheduleIndex);
        const jobRequirements = getJobRequirements(volunteerJob.title);
        await Job.collection.insertOne({
            ...volunteerJob,
            ...schedule,
            updatedAt: schedule.createdAt,
            employmentType: 'volunteer',
            jobType: 'Volunteer',
            workMode: 'on-site',
            salary: 'Unpaid volunteer opportunity',
            requirements: ['Interest in community service', 'Follow safeguarding and safety guidance'],
            ...jobRequirements,
            ...ACTIVE_JOB_STATUS_FIELDS,
            ...(staff && { postedBy: staff._id })
        });
        insertedCount += 1;
        volunteerCount += 1;
        scheduleIndex += 1;
    }

    return insertedCount;
}

async function backfillJobRequirements() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not configured.');
    }

    await mongoose.connect(process.env.MONGO_URI);
    try {
        const jobs = await Job.collection.find({
            $or: [
                ...missingValueConditions('experienceLevel'),
                ...missingValueConditions('educationLevel'),
                { employmentType: { $nin: EMPLOYMENT_TYPES } },
                { jobType: { $nin: JOB_TYPE_VALUES } }
            ]
        }, {
            projection: {
                _id: 1,
                title: 1,
                category: 1,
                workMode: 1,
                jobType: 1,
                employmentType: 1,
                experienceLevel: 1,
                educationLevel: 1
            }
        }).toArray();

        const operations = [];
        let experienceUpdates = 0;
        let educationUpdates = 0;
        let employmentTypeUpdates = 0;
        for (const job of jobs) {
            const requirements = getJobRequirements(job.title);
            for (const field of ['experienceLevel', 'educationLevel']) {
                if (!isMissing(job[field])) {
                    continue;
                }

                operations.push({
                    updateOne: {
                        filter: {
                            _id: job._id,
                            $or: missingValueConditions(field)
                        },
                        update: { $set: { [field]: requirements[field] } }
                    }
                });
                if (field === 'experienceLevel') {
                    experienceUpdates += 1;
                } else {
                    educationUpdates += 1;
                }
            }

            const employmentType = EMPLOYMENT_TYPES.includes(job.employmentType)
                ? job.employmentType
                : getBackfilledEmploymentType(job);
            if (!EMPLOYMENT_TYPES.includes(job.employmentType)) {
                operations.push({
                    updateOne: {
                        filter: {
                            _id: job._id,
                            employmentType: { $nin: EMPLOYMENT_TYPES }
                        },
                        update: { $set: { employmentType } }
                    }
                });
                employmentTypeUpdates += 1;
            }
            const jobType = EMPLOYMENT_TYPE_LABELS[employmentType];
            const needsRemoteModePreserved = job.jobType === 'Remote' && !job.workMode;
            if (job.jobType !== jobType || needsRemoteModePreserved) {
                const set = {};
                if (job.jobType !== jobType) {
                    set.jobType = jobType;
                }
                if (needsRemoteModePreserved) {
                    set.workMode = 'remote';
                }
                operations.push({
                    updateOne: {
                        filter: {
                            _id: job._id,
                            ...(job.jobType === undefined
                                ? { jobType: { $exists: false } }
                                : { jobType: job.jobType }),
                            ...(needsRemoteModePreserved
                                ? { workMode: { $in: [null, ''] } }
                                : {})
                        },
                        update: { $set: set }
                    }
                });
            }
        }

        if (operations.length > 0) {
            await Job.collection.bulkWrite(operations, { ordered: false });
        }

        const jobCount = await Job.collection.countDocuments({});
        const insertedVolunteers = await ensureVolunteerSeedJobs(jobCount);
        const verifiedOrganizationIds = await Organization.distinct(
            '_id',
            { verificationStatus: 'verified' }
        );
        const now = new Date();
        const publicConditions = [
            {
                $or: [
                    { publicationStatus: 'published', verificationStatus: 'verified' },
                    { publicationStatus: { $exists: false }, status: 'verified' }
                ]
            },
            {
                $or: [
                    { applicationDeadline: null },
                    { applicationDeadline: { $gte: now } }
                ]
            },
            {
                $or: [
                    { organization: null },
                    { organization: { $in: verifiedOrganizationIds } }
                ]
            }
        ];
        const typeCounts = await Promise.all(EMPLOYMENT_TYPES.map(async (employmentType) => ({
            employmentType,
            count: await Job.collection.countDocuments({
                $and: [...publicConditions, { employmentType }]
            })
        })));
        const underrepresented = typeCounts.filter(({ count }) => count < 2);
        if (underrepresented.length > 0) {
            throw new Error(
                `Fewer than two jobs are assigned to: ${underrepresented.map(({ employmentType }) => employmentType).join(', ')}`
            );
        }

        const remaining = await Job.collection.countDocuments({
            $or: [
                ...missingValueConditions('experienceLevel'),
                ...missingValueConditions('educationLevel'),
                { employmentType: { $nin: EMPLOYMENT_TYPES } },
                { jobType: { $nin: JOB_TYPE_VALUES } }
            ]
        });
        console.log(
            `Backfilled ${experienceUpdates} experience, ${educationUpdates} education, and `
            + `${employmentTypeUpdates} employment type fields; added ${insertedVolunteers} volunteer jobs.`
        );
        console.log(
            'Public jobs by employment type: '
            + typeCounts.map(({ employmentType, count }) => `${employmentType}: ${count}`).join(' | ')
        );
        console.log(`${remaining} jobs have incomplete requirements or a legacy employment type.`);
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    backfillJobRequirements().catch((error) => {
        console.error('Failed to backfill job requirements:', error.message);
        if (mongoose.connection.readyState !== 0) {
            mongoose.disconnect().catch(() => {
                console.error('Failed to disconnect from MongoDB.');
            });
        }
        process.exitCode = 1;
    });
}

module.exports = { backfillJobRequirements };
