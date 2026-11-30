const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const POSTED_DATE_START = '2026-08-01';
const POSTED_DATE_END = '2026-11-24';
const OPEN_DATES = Object.freeze([
    '2026-11-24',
    '2026-11-25',
    '2026-11-26',
    '2026-11-27',
    '2026-11-28',
    '2026-11-29',
    '2026-11-30',
    '2026-12-01'
]);

function addDays(date, days) {
    return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_IN_MILLISECONDS)
        .toISOString()
        .slice(0, 10);
}

const JOB_SCHEDULES = Object.freeze(OPEN_DATES.map((openDate) => Object.freeze({
    postedDateStart: POSTED_DATE_START,
    postedDateEnd: POSTED_DATE_END,
    openDateStart: openDate,
    openDateEnd: openDate,
    deadlineStart: addDays(openDate, 15),
    deadlineEnd: addDays(openDate, 45),
    isFeatured: openDate === '2026-12-01'
})));

const ACTIVE_JOB_STATUS_FIELDS = Object.freeze({
    status: 'verified',
    publicationStatus: 'published',
    verificationStatus: 'verified'
});
function dateAtOffset(startDate, endDate, offset) {
    const start = Date.parse(`${startDate}T00:00:00.000Z`);
    const end = Date.parse(`${endDate}T00:00:00.000Z`);
    const dayCount = Math.floor((end - start) / DAY_IN_MILLISECONDS) + 1;
    return new Date(start + (offset % dayCount) * DAY_IN_MILLISECONDS);
}

function getScheduledJobFields(index) {
    if (!Number.isInteger(index) || index < 0) {
        throw new RangeError('Job schedule index must be a non-negative integer');
    }

    const scheduleIndex = index % JOB_SCHEDULES.length;
    const occurrence = Math.floor(index / JOB_SCHEDULES.length);
    const schedule = JOB_SCHEDULES[scheduleIndex];
    return {
        createdAt: dateAtOffset(schedule.postedDateStart, schedule.postedDateEnd, index),
        openDate: dateAtOffset(schedule.openDateStart, schedule.openDateEnd, 0),
        deadline: dateAtOffset(
            schedule.deadlineStart,
            schedule.deadlineEnd,
            occurrence * 7 + scheduleIndex
        ),
        isFeatured: schedule.isFeatured
    };
}

module.exports = {
    JOB_SCHEDULES,
    ACTIVE_JOB_STATUS_FIELDS,
    getScheduledJobFields
};
