const test = require('node:test');
const assert = require('node:assert/strict');
const {
    inferRequirementLevels,
    normalizeEducationLevel,
    normalizeEmploymentType,
    normalizeExperienceLevel
} = require('../scripts/importLegacyJobs');

test('normalizes legacy employment type fields and common variants', () => {
    const cases = [
        [{ employmentType: 'FULL TIME' }, 'full-time'],
        [{ employmentType: 'Part Time' }, 'part-time'],
        [{ jobType: 'Contractor' }, 'contract'],
        [{ type: 'Intern' }, 'internship'],
        [{ type: 'Freelancer' }, 'freelance'],
        [{ type: 'Voluntary' }, 'volunteer'],
        [{ type: 'Temp' }, 'temporary'],
        [{ employment_type: 'Fixed Term' }, 'contract']
    ];

    for (const [source, expected] of cases) {
        assert.equal(normalizeEmploymentType(source), expected);
    }
});

test('does not silently map unknown explicit employment types to full-time', () => {
    assert.throws(
        () => normalizeEmploymentType({ _id: 'legacy-id', type: 'Seasonal Permanent' }),
        /Unsupported employment type "Seasonal Permanent" in type on legacy job legacy-id/
    );
});

test('normalizes experience and education labels to the Job schema enums', () => {
    assert.equal(normalizeExperienceLevel('No experience'), 'entry');
    assert.equal(normalizeExperienceLevel('1-3 years'), 'junior');
    assert.equal(normalizeExperienceLevel('10+ years'), 'executive');
    assert.equal(normalizeEducationLevel("Bachelor's Degree"), 'bachelors');
    assert.equal(normalizeEducationLevel("Master's Degree"), 'masters');
    assert.equal(normalizeEducationLevel('PhD'), 'doctorate');
    assert.equal(normalizeEducationLevel('No specific education requirement'), 'any');
});

test('uses explicit USD salary thresholds without applying them to other currencies', () => {
    assert.deepEqual(
        inferRequirementLevels({
            title: 'Software Engineer',
            employmentType: 'full-time',
            currency: 'USD',
            salaryMin: 5000,
            salaryMax: 7000
        }),
        { experienceLevel: 'senior', educationLevel: 'masters' }
    );
    assert.deepEqual(
        inferRequirementLevels({
            title: 'Software Engineer',
            employmentType: 'full-time',
            currency: 'KES',
            salaryMin: 500,
            salaryMax: 700,
            experienceLevel: 'junior'
        }),
        { experienceLevel: 'mid', educationLevel: 'bachelors' }
    );
});

test('uses employment type and title exceptions for volunteer and internship roles', () => {
    assert.deepEqual(
        inferRequirementLevels({
            title: 'Volunteer Literacy Tutor',
            employmentType: 'volunteer'
        }),
        { experienceLevel: 'entry', educationLevel: 'none' }
    );
    assert.deepEqual(
        inferRequirementLevels({
            title: 'Software Engineering Intern',
            employmentType: 'internship'
        }),
        { experienceLevel: 'entry', educationLevel: 'certificate' }
    );
});
