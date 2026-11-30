const EMPLOYMENT_TYPES = Object.freeze([
    'full-time',
    'part-time',
    'contract',
    'internship',
    'freelance',
    'volunteer',
    'temporary'
]);

const EMPLOYMENT_TYPE_LABELS = Object.freeze({
    'full-time': 'Full-time',
    'part-time': 'Part-time',
    contract: 'Contract',
    internship: 'Internship',
    freelance: 'Freelance',
    volunteer: 'Volunteer',
    temporary: 'Temporary'
});

const JOB_TYPE_VALUES = Object.freeze(Object.values(EMPLOYMENT_TYPE_LABELS));
const LEGACY_EMPLOYMENT_TYPES = Object.freeze(Object.fromEntries(
    EMPLOYMENT_TYPES.map((type) => [type, EMPLOYMENT_TYPE_LABELS[type]])
));

const VOLUNTEER_SEED_JOBS = Object.freeze([
    Object.freeze({
        title: 'Community Outreach Volunteer',
        company: 'Kakuma Community Support Network',
        location: 'Kakuma, Turkana County',
        category: 'Volunteer Opportunities',
        description: 'Support community outreach activities with local partners. This is an unpaid volunteer opportunity focused on sharing service information, listening to community feedback, and referring people to appropriate support.'
    }),
    Object.freeze({
        title: 'Volunteer Literacy Tutor',
        company: 'Turkana Learning Volunteers',
        location: 'Kakuma, Turkana County',
        category: 'Volunteer Opportunities',
        description: 'Help learners practise reading and writing in small community sessions. This is an unpaid volunteer opportunity; coordinate lesson times with the local learning team and follow safeguarding guidance.'
    })
]);

function getEmploymentTypeForJob(job = {}) {
    const title = String(job.title || '').trim().toLowerCase();
    if (/\bvolunteer\b/.test(title)) {
        return 'volunteer';
    }
    if (/\bintern\b/.test(title)) {
        return 'internship';
    }
    if (/\bonline (english|mathematics) tutor\b/.test(title)) {
        return 'part-time';
    }
    if (/\b(agricultural worker|construction worker|hotel housekeeper|food and beverage attendant)\b/.test(title)) {
        return 'temporary';
    }
    if (job.category === 'Global Remote & Freelance') {
        return /assistant|tutor|writer|copywriter|transcriptionist|data entry/i.test(title)
            ? 'contract'
            : 'freelance';
    }

    const legacyType = typeof job.jobType === 'string'
        ? job.jobType.trim().toLowerCase()
        : '';
    const legacyEmploymentType = Object.entries(EMPLOYMENT_TYPE_LABELS)
        .find(([, label]) => label.toLowerCase() === legacyType)?.[0];
    if (legacyEmploymentType) {
        return legacyEmploymentType;
    }
    if (job.workMode === 'remote' || legacyType === 'remote') {
        return 'freelance';
    }
    return 'full-time';
}

module.exports = {
    EMPLOYMENT_TYPES,
    EMPLOYMENT_TYPE_LABELS,
    JOB_TYPE_VALUES,
    LEGACY_EMPLOYMENT_TYPES,
    VOLUNTEER_SEED_JOBS,
    getEmploymentTypeForJob
};
