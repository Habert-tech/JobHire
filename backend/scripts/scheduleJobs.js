const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const Job = require('../models/Job');
const {
    JOB_SCHEDULES,
    ACTIVE_JOB_STATUS_FIELDS,
    getScheduledJobFields
} = require('../utils/jobSchedule');

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

async function scheduleJobs() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not configured.');
    }

    await mongoose.connect(process.env.MONGO_URI);
    try {
        const jobs = await Job.collection
            .find({}, { projection: { _id: 1, postedAt: 1 } })
            .sort({ _id: 1 })
            .toArray();
        const samples = Array(JOB_SCHEDULES.length).fill(null);
        for (let index = 0; index < jobs.length; index += 1) {
            const job = jobs[index];
            const schedule = getScheduledJobFields(index);
            const fields = { ...schedule, ...ACTIVE_JOB_STATUS_FIELDS };
            if (Object.hasOwn(job, 'postedAt')) {
                fields.postedAt = schedule.createdAt;
            }
            const result = await Job.collection.updateOne(
                { _id: job._id },
                { $set: fields }
            );
            if (result.matchedCount !== 1) {
                throw new Error('Not all jobs were updated during scheduling.');
            }
            const scheduleIndex = index % JOB_SCHEDULES.length;
            if (!samples[scheduleIndex]) {
                samples[scheduleIndex] = schedule;
            }
        }

        for (let index = 0; index < JOB_SCHEDULES.length; index += 1) {
            const schedule = JOB_SCHEDULES[index];
            const openDateStart = new Date(`${schedule.openDateStart}T00:00:00.000Z`);
            const openDateEnd = new Date(
                Date.parse(`${schedule.openDateEnd}T00:00:00.000Z`) + DAY_IN_MILLISECONDS
            );
            const count = await Job.collection.countDocuments({
                openDate: { $gte: openDateStart, $lt: openDateEnd },
                ...ACTIVE_JOB_STATUS_FIELDS
            });
            const sample = samples[index];
            const sampleDates = sample
                ? `Posted ${sample.createdAt.toISOString().slice(0, 10)}, `
                    + `open ${sample.openDate.toISOString().slice(0, 10)}, `
                    + `deadline ${sample.deadline.toISOString().slice(0, 10)}`
                : 'No jobs assigned';
            console.log(
                `Open ${schedule.openDateStart} | `
                + `Deadline ${schedule.deadlineStart} to ${schedule.deadlineEnd} | `
                + `Sample: ${sampleDates} | Featured ${schedule.isFeatured} | Jobs ${count}`
            );
        }
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    scheduleJobs().catch((error) => {
        console.error('Failed to schedule jobs:', error.name || 'Error', error.code || 'UNKNOWN');
        if (mongoose.connection.readyState !== 0) {
            mongoose.disconnect().catch(() => {
                console.error('Failed to disconnect from MongoDB.');
            });
        }
        process.exitCode = 1;
    });
}

module.exports = { scheduleJobs };
