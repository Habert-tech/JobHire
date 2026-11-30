const assert = require('node:assert/strict');
const { test } = require('node:test');
const Job = require('../models/Job');
const { parseJobSearchQuery } = require('../utils/jobDiscovery');
const { getJobRequirements } = require('../utils/jobRequirements');
const {
    EMPLOYMENT_TYPES,
    VOLUNTEER_SEED_JOBS,
    getEmploymentTypeForJob
} = require('../utils/jobEmploymentTypes');

test('job requirements are role-appropriate and valid schema levels', () => {
    const examples = [
        ['Data Analytics Intern', 'entry', 'bachelors'],
        ['Programme Manager - Nutrition', 'senior', 'bachelors'],
        ['Security Guard', 'entry', 'secondary'],
        ['Director of Engineering', 'executive', 'masters']
    ];

    for (const [title, experienceLevel, educationLevel] of examples) {
        const requirements = getJobRequirements(title);
        assert.deepEqual(requirements, { experienceLevel, educationLevel });
        assert.ok(Job.EXPERIENCE_LEVELS.includes(requirements.experienceLevel));
        assert.ok(Job.EDUCATION_LEVELS.includes(requirements.educationLevel));
    }
});

test('employment type options match the supported values and have seeded coverage', () => {
    assert.deepEqual(EMPLOYMENT_TYPES, [
        'full-time',
        'part-time',
        'contract',
        'internship',
        'freelance',
        'volunteer',
        'temporary'
    ]);
    assert.deepEqual(Job.EMPLOYMENT_TYPES, EMPLOYMENT_TYPES);
    assert.deepEqual(Job.schema.path('jobType').enumValues, [
        'Full-time',
        'Part-time',
        'Contract',
        'Internship',
        'Freelance',
        'Volunteer',
        'Temporary'
    ]);

    const seedExamples = [
        { title: 'Nutrition Officer' },
        { title: 'Project Coordinator' },
        { title: 'Online English Tutor', category: 'Global Remote & Freelance' },
        { title: 'Online Mathematics Tutor', category: 'Global Remote & Freelance' },
        { title: 'Virtual Assistant', category: 'Global Remote & Freelance' },
        { title: 'Remote Content Writer', category: 'Global Remote & Freelance' },
        { title: 'Administrative Intern' },
        { title: 'Data Analytics Intern' },
        { title: 'Remote Full Stack Developer', category: 'Global Remote & Freelance' },
        { title: 'Data Scientist', category: 'Global Remote & Freelance' },
        ...VOLUNTEER_SEED_JOBS,
        { title: 'Hotel Housekeeper' },
        { title: 'Agricultural Worker' }
    ];
    const counts = Object.fromEntries(EMPLOYMENT_TYPES.map((type) => [type, 0]));
    for (const job of seedExamples) {
        counts[getEmploymentTypeForJob(job)] += 1;
    }

    for (const type of EMPLOYMENT_TYPES) {
        assert.ok(counts[type] >= 2, `${type} should have multiple seeded jobs`);
        assert.equal(parseJobSearchQuery({ employmentType: type }).employmentType, type);
    }
    assert.throws(
        () => parseJobSearchQuery({ employmentType: 'apprenticeship' }),
        /employmentType is invalid/
    );
});
