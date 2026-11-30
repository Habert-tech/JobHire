const mongoose = require('mongoose');
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const Staff = require('../models/Staff');
const Organization = require('../models/Organization');
const Job = require('../models/Job');
const Application = require('../models/Application');
const JobReport = require('../models/JobReport');
const AIUsageLog = require('../models/AIUsageLog');
const AuditLog = require('../models/AuditLog');

const TARGET_DATABASE_NAME = 'jobhire';
const FORBIDDEN_DATABASE_NAMES = new Set(['job_posted', 'jobs_posted', 'sample_mflix']);
const SEED_TIMESTAMP = new Date('2026-11-25T00:00:00.000Z');

function objectId(value) {
    return new mongoose.Types.ObjectId(value);
}

function date(value) {
    return new Date(value);
}

function assertTargetDatabaseName(databaseName) {
    if (FORBIDDEN_DATABASE_NAMES.has(databaseName)) {
        throw new Error(`Refusing to use forbidden database "${databaseName}".`);
    }
    if (databaseName !== TARGET_DATABASE_NAME) {
        throw new Error(`MONGO_URI must target the "${TARGET_DATABASE_NAME}" database.`);
    }
}

function assertMongoUriTarget(uri) {
    let parsedUri;
    try {
        parsedUri = new URL(uri);
    } catch {
        throw new Error('MONGO_URI must be a valid MongoDB connection URI.');
    }

    if (parsedUri.protocol !== 'mongodb:' && parsedUri.protocol !== 'mongodb+srv:') {
        throw new Error('MONGO_URI must use mongodb:// or mongodb+srv://.');
    }

    let pathDatabaseName;
    try {
        pathDatabaseName = decodeURIComponent(
            parsedUri.pathname.replace(/^\/+/, '').split('/')[0] || ''
        );
    } catch {
        throw new Error('MONGO_URI contains an invalid database name.');
    }

    const queryDatabaseName = parsedUri.searchParams.get('dbName');
    const configuredNames = [pathDatabaseName, queryDatabaseName].filter(Boolean);
    if (configuredNames.length === 0) {
        throw new Error('MONGO_URI must specify the jobhire database.');
    }
    for (const databaseName of configuredNames) {
        assertTargetDatabaseName(databaseName);
    }
}

async function upsertDocuments(collectionName, Model, documents, getFilter) {
    if (Model.collection.collectionName !== collectionName) {
        throw new Error(
            `Expected ${Model.modelName} to use "${collectionName}", `
            + `but Mongoose resolves "${Model.collection.collectionName}".`
        );
    }

    const counts = { inserted: 0, updated: 0, unchanged: 0 };
    for (const seedDocument of documents) {
        const document = new Model(seedDocument);
        await document.validate();

        const values = document.toObject({ depopulate: true, versionKey: false });
        const seedId = values._id;
        delete values._id;

        const filter = getFilter(seedDocument);
        const update = { $set: values };
        if (!Object.prototype.hasOwnProperty.call(filter, '_id')) {
            update.$setOnInsert = { _id: seedId };
        }

        const result = await Model.updateOne(filter, update, {
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
            timestamps: false
        });

        if (result.upsertedCount > 0) {
            counts.inserted += result.upsertedCount;
        } else if (result.modifiedCount > 0) {
            counts.updated += result.modifiedCount;
        } else {
            counts.unchanged += 1;
        }
    }

    const total = await Model.countDocuments({});
    const [sizeResult] = await Model.collection.aggregate([
        {
            $group: {
                _id: null,
                documentBytes: { $sum: { $bsonSize: '$$ROOT' } }
            }
        }
    ]).toArray();
    const documentBytes = sizeResult?.documentBytes || 0;

    console.log(
        `${collectionName}: inserted ${counts.inserted}, updated ${counts.updated}, `
        + `unchanged ${counts.unchanged}; total ${total}; document BSON ${documentBytes} bytes`
    );

    if (total === 0 || documentBytes === 0) {
        throw new Error(`Collection "${collectionName}" is empty after seeding.`);
    }

    return counts;
}

async function requireSeedDocument(Model, filter, label) {
    const document = await Model.findOne(filter).select('_id').lean();
    if (!document) {
        throw new Error(`Could not find seeded ${label}.`);
    }
    return document;
}

const STAFF_RECORDS = [
    {
        _id: objectId('66f100000000000000000001'),
        email: 'alex.mwangi@blueacacia.example',
        displayName: 'Alex Mwangi',
        name: 'Alex Mwangi',
        role: 'employer',
        department: 'Engineering',
        accountStatus: 'active',
        isVerified: true,
        headline: 'Technology company recruiter',
        location: 'Nairobi, Kenya',
        workModePreference: 'hybrid'
    },
    {
        _id: objectId('66f100000000000000000002'),
        email: 'grace.nabirye@orbittalent.example',
        displayName: 'Grace Nabirye',
        name: 'Grace Nabirye',
        role: 'employer',
        department: 'Talent Acquisition',
        accountStatus: 'active',
        isVerified: true,
        headline: 'Recruitment and talent partner',
        location: 'Kampala, Uganda',
        workModePreference: 'any'
    },
    {
        _id: objectId('66f100000000000000000003'),
        email: 'admin@jobhire.example',
        displayName: 'JobHire Seed Administrator',
        name: 'JobHire Seed Administrator',
        role: 'admin',
        department: 'Platform Operations',
        accountStatus: 'active',
        isVerified: true,
        location: 'Nairobi, Kenya',
        workModePreference: 'any'
    },
    {
        _id: objectId('66f100000000000000000004'),
        email: 'amina.kamau@candidate.example',
        displayName: 'Amina Kamau',
        name: 'Amina Kamau',
        role: 'jobseeker',
        accountStatus: 'active',
        isVerified: true,
        headline: 'Backend developer with three years of experience',
        skills: ['Node.js', 'MongoDB', 'REST APIs'],
        location: 'Nairobi, Kenya',
        workModePreference: 'hybrid'
    },
    {
        _id: objectId('66f100000000000000000005'),
        email: 'daniel.okello@candidate.example',
        displayName: 'Daniel Okello',
        name: 'Daniel Okello',
        role: 'jobseeker',
        accountStatus: 'active',
        isVerified: true,
        headline: 'Product designer focused on accessible digital services',
        skills: ['Figma', 'Prototyping', 'Accessibility'],
        location: 'Kampala, Uganda',
        workModePreference: 'remote'
    }
];

const ORGANIZATION_RECORDS = [
    {
        _id: objectId('66f200000000000000000001'),
        ownerEmail: 'alex.mwangi@blueacacia.example',
        name: 'Blue Acacia Technologies',
        type: 'private company',
        description: 'A regional software company building reliable digital tools for businesses and public services.',
        website: 'https://blueacacia.example',
        officialEmail: 'careers@blueacacia.example',
        country: 'Kenya',
        location: 'Nairobi',
        industry: 'Software Development',
        verificationStatus: 'verified'
    },
    {
        _id: objectId('66f200000000000000000002'),
        ownerEmail: 'grace.nabirye@orbittalent.example',
        name: 'Orbit Talent Partners',
        type: 'recruitment agency',
        description: 'A talent partner connecting experienced technology professionals with growing organizations across East Africa.',
        website: 'https://orbittalent.example',
        officialEmail: 'hello@orbittalent.example',
        country: 'Uganda',
        location: 'Kampala',
        industry: 'Recruitment',
        verificationStatus: 'verified'
    }
];

const JOB_TEMPLATES = [
    {
        _id: objectId('66f300000000000000000001'),
        organizationKey: 'blue-acacia',
        postedByEmail: 'alex.mwangi@blueacacia.example',
        title: 'Senior Backend Engineer',
        company: 'Blue Acacia Technologies',
        location: 'Nairobi, Kenya',
        country: 'Kenya',
        city: 'Nairobi',
        workMode: 'hybrid',
        employmentType: 'full-time',
        experienceLevel: 'senior',
        educationLevel: 'bachelors',
        salaryMin: 42000,
        salaryMax: 60000,
        currency: 'USD',
        openDate: date('2026-11-01T00:00:00.000Z'),
        deadline: date('2027-01-15T23:59:59.000Z'),
        applicationDeadline: date('2027-01-15T23:59:59.000Z'),
        isFeatured: true,
        description: 'Design and operate secure backend services for products used across East Africa. Collaborate with product and infrastructure teams, review code, and help improve service reliability.',
        jobType: 'Full-time',
        category: 'Software Engineering',
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified',
        requirements: ['Five or more years building production APIs', 'Experience with Node.js and MongoDB', 'Strong testing and code review practices'],
        skills: ['Node.js', 'MongoDB', 'API Design'],
        applicationMethod: 'internal',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP
    },
    {
        _id: objectId('66f300000000000000000002'),
        organizationKey: 'blue-acacia',
        postedByEmail: 'alex.mwangi@blueacacia.example',
        title: 'Product Designer',
        company: 'Blue Acacia Technologies',
        location: 'Nairobi, Kenya',
        country: 'Kenya',
        city: 'Nairobi',
        workMode: 'hybrid',
        employmentType: 'full-time',
        experienceLevel: 'mid',
        educationLevel: 'any',
        salaryMin: 30000,
        salaryMax: 44000,
        currency: 'USD',
        openDate: date('2026-11-03T00:00:00.000Z'),
        deadline: date('2027-01-20T23:59:59.000Z'),
        applicationDeadline: date('2027-01-20T23:59:59.000Z'),
        description: 'Work with researchers and engineers to turn user needs into clear, accessible product experiences. Own design explorations from early concepts through implementation review.',
        jobType: 'Full-time',
        category: 'Design',
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified',
        requirements: ['Portfolio demonstrating shipped digital products', 'Experience with prototyping and usability testing', 'Understanding of accessible design'],
        skills: ['Figma', 'Prototyping', 'Accessibility'],
        applicationMethod: 'internal',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP
    },
    {
        _id: objectId('66f300000000000000000003'),
        organizationKey: 'blue-acacia',
        postedByEmail: 'alex.mwangi@blueacacia.example',
        title: 'Machine Learning Engineer',
        company: 'Blue Acacia Technologies',
        location: 'Remote, East Africa',
        country: 'Kenya',
        workMode: 'remote',
        remoteEligibility: { scope: 'regions', regions: ['East Africa'] },
        employmentType: 'contract',
        experienceLevel: 'mid',
        educationLevel: 'bachelors',
        salaryMin: 3500,
        salaryMax: 5000,
        currency: 'USD',
        openDate: date('2026-11-05T00:00:00.000Z'),
        deadline: date('2027-01-10T23:59:59.000Z'),
        applicationDeadline: date('2027-01-10T23:59:59.000Z'),
        description: 'Build and evaluate practical machine-learning features with a small product team. The initial six-month contract may be extended based on project needs.',
        jobType: 'Contract',
        category: 'Data and Machine Learning',
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified',
        requirements: ['Experience deploying machine-learning systems', 'Proficiency in Python and model evaluation', 'Clear technical communication'],
        skills: ['Python', 'Machine Learning', 'Model Evaluation'],
        applicationMethod: 'internal',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP
    },
    {
        _id: objectId('66f300000000000000000004'),
        organizationKey: 'orbit-talent',
        postedByEmail: 'grace.nabirye@orbittalent.example',
        title: 'Technical Recruiter',
        company: 'Orbit Talent Partners',
        location: 'Kampala, Uganda',
        country: 'Uganda',
        city: 'Kampala',
        workMode: 'on-site',
        employmentType: 'full-time',
        experienceLevel: 'mid',
        educationLevel: 'any',
        salaryMin: 26000,
        salaryMax: 36000,
        currency: 'USD',
        openDate: date('2026-11-02T00:00:00.000Z'),
        deadline: date('2027-01-12T23:59:59.000Z'),
        applicationDeadline: date('2027-01-12T23:59:59.000Z'),
        description: 'Manage thoughtful, organized hiring processes for software and data roles. Partner with candidates and client teams, keep records current, and communicate decisions promptly.',
        jobType: 'Full-time',
        category: 'Recruitment',
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified',
        requirements: ['Experience coordinating professional recruitment', 'Strong interviewing and candidate communication skills', 'Comfort using applicant tracking tools'],
        skills: ['Candidate Sourcing', 'Interview Coordination', 'Communication'],
        applicationMethod: 'internal',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP
    },
    {
        _id: objectId('66f300000000000000000005'),
        organizationKey: 'orbit-talent',
        postedByEmail: 'grace.nabirye@orbittalent.example',
        title: 'QA Automation Engineer',
        company: 'Orbit Talent Partners',
        location: 'Kampala, Uganda',
        country: 'Uganda',
        city: 'Kampala',
        workMode: 'hybrid',
        employmentType: 'full-time',
        experienceLevel: 'mid',
        educationLevel: 'diploma',
        salaryMin: 30000,
        salaryMax: 43000,
        currency: 'USD',
        openDate: date('2026-11-06T00:00:00.000Z'),
        deadline: date('2027-01-18T23:59:59.000Z'),
        applicationDeadline: date('2027-01-18T23:59:59.000Z'),
        description: 'Improve product quality through maintainable automated tests and close collaboration with developers. Help define test plans for web applications and APIs.',
        jobType: 'Full-time',
        category: 'Quality Assurance',
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified',
        requirements: ['Experience with browser or API test automation', 'Understanding of CI workflows', 'Careful bug reporting and prioritization'],
        skills: ['Playwright', 'API Testing', 'Continuous Integration'],
        applicationMethod: 'internal',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP
    },
    {
        _id: objectId('66f300000000000000000006'),
        organizationKey: 'orbit-talent',
        postedByEmail: 'grace.nabirye@orbittalent.example',
        title: 'Frontend Developer',
        company: 'Orbit Talent Partners',
        location: 'Remote, East Africa',
        country: 'Uganda',
        workMode: 'remote',
        remoteEligibility: { scope: 'regions', regions: ['East Africa'] },
        employmentType: 'contract',
        experienceLevel: 'junior',
        educationLevel: 'any',
        salaryMin: 2200,
        salaryMax: 3200,
        currency: 'USD',
        openDate: date('2026-11-07T00:00:00.000Z'),
        deadline: date('2027-01-25T23:59:59.000Z'),
        applicationDeadline: date('2027-01-25T23:59:59.000Z'),
        description: 'Help deliver responsive web interfaces for client projects. Work from design specifications, connect interfaces to APIs, and participate in code reviews.',
        jobType: 'Contract',
        category: 'Software Engineering',
        status: 'verified',
        publicationStatus: 'published',
        verificationStatus: 'verified',
        requirements: ['Experience with modern JavaScript and React', 'Knowledge of responsive HTML and CSS', 'Ability to work effectively with designers and API teams'],
        skills: ['JavaScript', 'React', 'CSS'],
        applicationMethod: 'internal',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP
    }
];

async function seedJobHire() {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
        throw new Error('MONGO_URI is not configured.');
    }
    assertMongoUriTarget(mongoUri);

    try {
        await mongoose.connect(mongoUri, { autoIndex: false });
        assertTargetDatabaseName(mongoose.connection.name);

        await upsertDocuments(
            'staffs',
            Staff,
            STAFF_RECORDS,
            (record) => ({ email: record.email })
        );

        const staffByEmail = {};
        for (const record of STAFF_RECORDS) {
            staffByEmail[record.email] = await requireSeedDocument(
                Staff,
                { email: record.email },
                `staff account "${record.email}"`
            );
        }

        const organizationRecords = ORGANIZATION_RECORDS.map((record) => {
            const { ownerEmail, ...organization } = record;
            return { ...organization, owner: staffByEmail[ownerEmail]._id };
        });
        await upsertDocuments(
            'organizations',
            Organization,
            organizationRecords,
            (record) => ({ owner: record.owner })
        );

        const organizationsByName = {};
        for (const record of organizationRecords) {
            organizationsByName[record.name] = await requireSeedDocument(
                Organization,
                { owner: record.owner },
                `organization "${record.name}"`
            );
        }

        const jobRecords = JOB_TEMPLATES.map((template) => {
            const { organizationKey, postedByEmail, ...job } = template;
            const organizationName = organizationKey === 'blue-acacia'
                ? 'Blue Acacia Technologies'
                : 'Orbit Talent Partners';
            return {
                ...job,
                organization: organizationsByName[organizationName]._id,
                postedBy: staffByEmail[postedByEmail]._id
            };
        });
        await upsertDocuments('jobs', Job, jobRecords, (record) => ({ _id: record._id }));

        const candidateEmails = [
            'amina.kamau@candidate.example',
            'daniel.okello@candidate.example'
        ];
        const applicationRecords = [
            {
                _id: objectId('66f400000000000000000001'),
                job: jobRecords[0]._id,
                applicant: staffByEmail[candidateEmails[0]]._id,
                resumeUrl: 'https://example.com/seed-resumes/amina-kamau.pdf',
                resumeStorageKey: 'seed/resumes/amina-kamau.pdf',
                coverLetter: 'I am interested in building dependable services and would welcome the opportunity to contribute my backend experience.',
                status: 'submitted',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f400000000000000000002'),
                job: jobRecords[1]._id,
                applicant: staffByEmail[candidateEmails[1]]._id,
                resumeUrl: 'https://example.com/seed-resumes/daniel-okello.pdf',
                resumeStorageKey: 'seed/resumes/daniel-okello.pdf',
                coverLetter: 'My product design work focuses on accessible experiences and close collaboration with engineering teams.',
                status: 'under_review',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f400000000000000000003'),
                job: jobRecords[3]._id,
                applicant: staffByEmail[candidateEmails[0]]._id,
                resumeUrl: 'https://example.com/seed-resumes/amina-kamau.pdf',
                resumeStorageKey: 'seed/resumes/amina-kamau.pdf',
                coverLetter: 'I enjoy helping teams communicate clearly and keeping people-focused processes organized.',
                status: 'shortlisted',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f400000000000000000004'),
                job: jobRecords[5]._id,
                applicant: staffByEmail[candidateEmails[1]]._id,
                resumeUrl: 'https://example.com/seed-resumes/daniel-okello.pdf',
                resumeStorageKey: 'seed/resumes/daniel-okello.pdf',
                coverLetter: 'I have built responsive interfaces and enjoy turning clear design specifications into polished web experiences.',
                status: 'interview',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            }
        ];
        await upsertDocuments(
            'applications',
            Application,
            applicationRecords,
            (record) => ({ job: record.job, applicant: record.applicant })
        );

        const reportRecords = [
            {
                _id: objectId('66f500000000000000000001'),
                job: jobRecords[2]._id,
                reporter: staffByEmail[candidateEmails[0]]._id,
                reason: 'misleading',
                details: 'The sample listing needs clarification about contract duration and expected weekly hours.',
                status: 'pending',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f500000000000000000002'),
                job: jobRecords[4]._id,
                reporter: staffByEmail[candidateEmails[1]]._id,
                reason: 'incorrect_information',
                details: 'Please confirm whether the stated hybrid schedule is current for this location.',
                status: 'reviewed',
                reviewNotes: 'Seed moderation example reviewed; listing details were confirmed with the organization.',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            }
        ];
        await upsertDocuments(
            'jobreports',
            JobReport,
            reportRecords,
            (record) => ({ job: record.job, reporter: record.reporter })
        );

        const usageRecords = [
            {
                _id: objectId('66f600000000000000000001'),
                actor: staffByEmail[candidateEmails[0]]._id,
                role: 'jobseeker',
                purpose: 'recommendation',
                provider: 'openrouter',
                model: 'seed-recommendation-model',
                promptTokens: 540,
                completionTokens: 180,
                latencyMs: 820,
                outcome: 'success',
                errorCode: '',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f600000000000000000002'),
                actor: staffByEmail[candidateEmails[1]]._id,
                role: 'jobseeker',
                purpose: 'resume_analysis',
                provider: 'gemini',
                model: 'seed-resume-analysis-model',
                promptTokens: 760,
                completionTokens: 240,
                latencyMs: 1240,
                outcome: 'success',
                errorCode: '',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f600000000000000000003'),
                actor: staffByEmail['alex.mwangi@blueacacia.example']._id,
                role: 'employer',
                purpose: 'tool',
                provider: 'openrouter',
                model: 'seed-employer-assistant-model',
                promptTokens: 410,
                completionTokens: 95,
                latencyMs: 670,
                outcome: 'success',
                errorCode: '',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            }
        ];
        await upsertDocuments(
            'aiusagelogs',
            AIUsageLog,
            usageRecords,
            (record) => ({ _id: record._id })
        );

        const auditRecords = [
            {
                _id: objectId('66f700000000000000000001'),
                actor: staffByEmail['admin@jobhire.example']._id,
                action: 'VERIFY_ORGANIZATION',
                targetType: 'Organization',
                targetId: organizationsByName['Blue Acacia Technologies']._id,
                reason: 'Seeded example of a completed organization verification.',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f700000000000000000002'),
                actor: staffByEmail['admin@jobhire.example']._id,
                action: 'APPROVE_JOB',
                targetType: 'Job',
                targetId: jobRecords[0]._id,
                reason: 'Seeded example of a published job approval.',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            },
            {
                _id: objectId('66f700000000000000000003'),
                actor: staffByEmail['admin@jobhire.example']._id,
                action: 'RESOLVE_REPORT',
                targetType: 'Report',
                targetId: reportRecords[1]._id,
                reason: 'Seeded example of a reviewed job report.',
                createdAt: SEED_TIMESTAMP,
                updatedAt: SEED_TIMESTAMP
            }
        ];
        await upsertDocuments(
            'auditlogs',
            AuditLog,
            auditRecords,
            (record) => ({ _id: record._id })
        );
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    }
}

if (require.main === module) {
    seedJobHire().catch((error) => {
        const message = error?.message || String(error);
        const safeMessage = process.env.MONGO_URI
            ? message.replace(process.env.MONGO_URI, '[redacted MONGO_URI]')
            : message;
        console.error(`Failed to seed JobHire: ${safeMessage}`);
        process.exitCode = 1;
    });
}

module.exports = { seedJobHire, assertMongoUriTarget };
