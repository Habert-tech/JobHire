const dns = require('dns');
const path = require('path');
dns.setServers(['8.8.8.8', '8.8.4.4']);

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const Job = require('../models/Job');
const Staff = require('../models/Staff');
const {
    ACTIVE_JOB_STATUS_FIELDS,
    getScheduledJobFields
} = require('../utils/jobSchedule');
const { getJobRequirements } = require('../utils/jobRequirements');
const {
    EMPLOYMENT_TYPE_LABELS,
    VOLUNTEER_SEED_JOBS,
    getEmploymentTypeForJob
} = require('../utils/jobEmploymentTypes');

const categories = [
    {
        name: 'Kakuma & Kalobeyei, Kenya',
        jobs: [
            ['Logistics and Procurement Assistant', 'Kakuma, Turkana County'],
            ['Nutrition Officer', 'Kakuma, Turkana County'],
            ['MEAL Officer', 'Kakuma, Turkana County'],
            ['Programme Manager – Nutrition', 'Kakuma, Turkana County'],
            ['Driver', 'Kakuma, Turkana County'],
            ['Project Officer', 'Kakuma, Turkana County'],
            ['Community Mobilizer', 'Kakuma, Turkana County'],
            ['Protection Officer', 'Kakuma, Turkana County'],
            ['Social Worker', 'Kakuma, Turkana County'],
            ['Education Officer', 'Kakuma, Turkana County'],
            ['Assistant Teacher', 'Kakuma, Turkana County'],
            ['Teaching Assistant', 'Kakuma, Turkana County'],
            ['Early Childhood Development Teacher', 'Kakuma, Turkana County'],
            ['Data Entry Clerk', 'Kakuma, Turkana County'],
            ['ICT Support Assistant', 'Kakuma, Turkana County'],
            ['Community Health Worker', 'Kakuma, Turkana County'],
            ['Nurse', 'Kakuma, Turkana County'],
            ['Nutrition Assistant', 'Kakuma, Turkana County'],
            ['Warehouse Assistant', 'Kakuma, Turkana County'],
            ['Procurement Assistant', 'Kakuma, Turkana County'],
            ['Monitoring and Evaluation Assistant', 'Kakuma, Turkana County'],
            ['Finance Assistant', 'Kakuma, Turkana County'],
            ['Administrative Assistant', 'Kakuma, Turkana County'],
            ['Livelihoods Officer', 'Kakuma, Turkana County'],
            ['Vocational Training Instructor', 'Kakuma, Turkana County'],
            ['Security Guard', 'Kakuma, Turkana County'],
            ['Electrician', 'Kakuma, Turkana County'],
            ['Plumber', 'Kakuma, Turkana County'],
            ['Mechanic', 'Kakuma, Turkana County'],
            ['Tailor', 'Kakuma, Turkana County'],
            ['Youth Programme Assistant', 'Kakuma, Turkana County'],
            ['Field Officer', 'Kalobeyei, Turkana County'],
            ['Community Development Officer', 'Kalobeyei, Turkana County'],
            ['Agricultural Extension Assistant', 'Kalobeyei, Turkana County'],
            ['Project Assistant', 'Kalobeyei, Turkana County'],
        ],
        companies: [
            'Turkana Community Development Initiative',
            'Kakuma Health and Learning Alliance',
            'Frontier Humanitarian Services',
            'Kalobeyei Development Partnership',
            'North Rift Relief Network',
        ],
    },
    {
        name: 'Other Locations in Kenya',
        jobs: [
            ['Data Analytics Intern', 'Nairobi, Kenya'],
            ['Administrative Intern', 'Nairobi, Kenya'],
            ['Human Resources Intern', 'Nairobi, Kenya'],
            ['Junior Software Developer', 'Nairobi, Kenya'],
            ['IT Support Intern', 'Nakuru, Kenya'],
            ['Guest Experience Expert', 'Nairobi, Kenya'],
            ['Purchasing Assistant', 'Nairobi, Kenya'],
            ['Business Development Intern', 'Nairobi, Kenya'],
            ['Full Stack Developer', 'Nairobi, Kenya'],
            ['Frontend Developer', 'Nairobi, Kenya'],
            ['Backend Developer', 'Nairobi, Kenya'],
            ['Software Engineer', 'Nairobi, Kenya'],
            ['Cybersecurity Analyst', 'Nairobi, Kenya'],
            ['Data Analyst', 'Nairobi, Kenya'],
            ['Database Administrator', 'Nairobi, Kenya'],
            ['Network Administrator', 'Nairobi, Kenya'],
            ['Digital Marketing Officer', 'Nairobi, Kenya'],
            ['Accountant', 'Nairobi, Kenya'],
            ['Sales Representative', 'Mombasa, Kenya'],
            ['Customer Service Representative', 'Mombasa, Kenya'],
            ['Hotel Receptionist', 'Mombasa, Kenya'],
            ['Hospitality Assistant', 'Kisumu, Kenya'],
            ['Agricultural Officer', 'Eldoret, Kenya'],
            ['Project Coordinator', 'Garissa, Kenya'],
            ['Logistics Officer', 'Lodwar, Kenya'],
            ['Clinical Officer', 'Nakuru, Kenya'],
            ['Electrical Technician', 'Thika, Kenya'],
            ['Warehouse Supervisor', 'Nairobi, Kenya'],
            ['Procurement Officer', 'Nairobi, Kenya'],
            ['School Administrator', 'Kisumu, Kenya'],
            ['Graphic Designer', 'Nairobi, Kenya'],
            ['Virtual Assistant', 'Remote, Kenya'],
            ['Online Tutor', 'Remote, Kenya'],
            ['Content Writer', 'Remote, Kenya'],
            ['Customer Support Agent', 'Remote, Kenya'],
        ],
        companies: [
            'Nairobi Digital Works',
            'East Africa Talent Partners',
            'Coastal Hospitality Group',
            'Kenya Business Services',
            'Rift Valley Professional Network',
        ],
    },
    {
        name: 'Outside Kenya (International)',
        jobs: [
            ['Graduate Software Engineer', 'Worldwide / Remote'],
            ['Commis Chef', 'Dubai, UAE'],
            ['Director of Engineering', 'Riyadh, Saudi Arabia'],
            ['Food and Beverage Attendant', 'Australia'],
            ['Duty Manager', 'New Zealand'],
            ['Registered Nurse', 'United Kingdom'],
            ['Care Assistant', 'United Kingdom'],
            ['Construction Worker', 'Qatar'],
            ['Electrician', 'United Arab Emirates'],
            ['Mechanical Engineer', 'Germany'],
            ['Civil Engineer', 'Canada'],
            ['Hotel Housekeeper', 'Qatar'],
            ['Restaurant Supervisor', 'Saudi Arabia'],
            ['Warehouse Operative', 'Poland'],
            ['Truck Driver', 'Canada'],
            ['Agricultural Worker', 'Australia'],
            ['Software Developer', 'Germany'],
            ['Data Scientist', 'United States'],
            ['AI Engineer', 'United States'],
            ['Cybersecurity Engineer', 'United Kingdom'],
            ['Project Manager', 'United Arab Emirates'],
            ['Customer Service Representative', 'Philippines'],
            ['Finance Analyst', 'United Kingdom'],
            ['Logistics Coordinator', 'Netherlands'],
            ['Research Assistant', 'United States'],
        ],
        companies: [
            'International Career Network',
            'Global Hospitality Partners',
            'Northstar Engineering Group',
            'Worldwide Health and Care',
            'Continental Operations Group',
        ],
    },
    {
        name: 'Global Remote & Freelance',
        jobs: [
            ['Remote Full Stack Developer', 'Worldwide / Remote'],
            ['Remote Frontend Developer', 'Worldwide / Remote'],
            ['Remote Backend Developer', 'Worldwide / Remote'],
            ['Remote Software Engineer', 'Worldwide / Remote'],
            ['AI Engineer', 'Worldwide / Remote'],
            ['Machine Learning Engineer', 'Worldwide / Remote'],
            ['Data Analyst', 'Worldwide / Remote'],
            ['Data Scientist', 'Worldwide / Remote'],
            ['DevOps Engineer', 'Worldwide / Remote'],
            ['Cloud Engineer', 'Worldwide / Remote'],
            ['Cybersecurity Analyst', 'Worldwide / Remote'],
            ['UI/UX Designer', 'Worldwide / Remote'],
            ['Graphic Designer', 'Worldwide / Remote'],
            ['Virtual Assistant', 'Worldwide / Remote'],
            ['Customer Support Specialist', 'Worldwide / Remote'],
            ['Technical Support Specialist', 'Worldwide / Remote'],
            ['Digital Marketing Specialist', 'Worldwide / Remote'],
            ['SEO Specialist', 'Worldwide / Remote'],
            ['Content Writer', 'Worldwide / Remote'],
            ['Copywriter', 'Worldwide / Remote'],
            ['Online English Tutor', 'Worldwide / Remote'],
            ['Online Mathematics Tutor', 'Worldwide / Remote'],
            ['Project Coordinator', 'Worldwide / Remote'],
            ['Product Manager', 'Worldwide / Remote'],
            ['Business Development Representative', 'Worldwide / Remote'],
            ['Sales Development Representative', 'Worldwide / Remote'],
            ['Social Media Manager', 'Worldwide / Remote'],
            ['Video Editor', 'Worldwide / Remote'],
            ['WordPress Developer', 'Worldwide / Remote'],
            ['Mobile App Developer', 'Worldwide / Remote'],
            ['QA Engineer / Software Tester', 'Worldwide / Remote'],
            ['Blockchain Developer', 'Worldwide / Remote'],
            ['Research Assistant', 'Worldwide / Remote'],
            ['Transcriptionist', 'Worldwide / Remote'],
            ['Data Entry Specialist', 'Worldwide / Remote'],
        ],
        companies: [
            'OpenPath Digital',
            'Orbit Remote Services',
            'Global Work Collective',
            'Brightline Online',
            'Distributed Talent Studio',
        ],
    },
];

const internationalPay = {
    'Dubai, UAE': ['AED', 9000, 16000],
    'Riyadh, Saudi Arabia': ['SAR', 12000, 22000],
    Australia: ['AUD', 5000, 8500],
    'New Zealand': ['NZD', 4500, 7500],
    'United Kingdom': ['GBP', 2800, 5200],
    Qatar: ['QAR', 8000, 15000],
    'United Arab Emirates': ['AED', 9000, 16000],
    Germany: ['EUR', 3500, 6500],
    Canada: ['CAD', 4500, 7500],
    Poland: ['PLN', 7000, 13000],
    'United States': ['USD', 5000, 9000],
    Philippines: ['PHP', 45000, 90000],
    Netherlands: ['EUR', 3500, 6500],
};

const jobListings = categories.flatMap((group) =>
    group.jobs.map(([title, location], index) => ({
        title,
        location,
        category: group.name,
        company: group.companies[index % group.companies.length],
        categoryIndex: index,
    }))
).concat(VOLUNTEER_SEED_JOBS.map((job) => ({ ...job, categoryIndex: 0 })));

function getCompensation(job) {
    if (getEmploymentTypeForJob(job) === 'volunteer') {
        return 'Unpaid volunteer opportunity';
    }

    const index = job.categoryIndex;

    if (job.category === 'Kakuma & Kalobeyei, Kenya') {
        const minimum = 38000 + (index % 6) * 9000;
        const maximum = minimum + 30000 + (index % 4) * 10000;
        return `KES ${minimum.toLocaleString()}–${maximum.toLocaleString()} per month`;
    }

    if (job.category === 'Other Locations in Kenya') {
        const minimum = 45000 + (index % 7) * 12000;
        const maximum = minimum + 40000 + (index % 5) * 15000;
        return `KES ${minimum.toLocaleString()}–${maximum.toLocaleString()} per month`;
    }

    if (job.category === 'Global Remote & Freelance') {
        const minimum = 1500 + (index % 6) * 500;
        const maximum = minimum + 2000 + (index % 4) * 1000;
        return `USD ${minimum.toLocaleString()}–${maximum.toLocaleString()} per month`;
    }

    const [currency, minimum, maximum] = internationalPay[job.location] || ['USD', 3500, 6500];
    return `${currency} ${minimum.toLocaleString()}–${maximum.toLocaleString()} per month`;
}

function getJobType(job) {
    return EMPLOYMENT_TYPE_LABELS[getEmploymentTypeForJob(job)];
}

function getDescription(job) {
    if (getEmploymentTypeForJob(job) === 'volunteer') {
        return job.description;
    }

    const role = job.title.toLowerCase();

    if (job.category === 'Kakuma & Kalobeyei, Kenya') {
        return `Deliver ${role} activities in ${job.location}, working with programme teams and community partners. Maintain clear records, contribute to reliable day-to-day services, and follow safeguarding, safety, and accountability standards.`;
    }

    if (job.category === 'Other Locations in Kenya') {
        return `Join a Kenya-based team in ${job.location} and support its ${role} work. Coordinate with colleagues and customers, keep accurate records, and meet agreed service, quality, and safety standards.`;
    }

    if (job.category === 'Outside Kenya (International)') {
        return `Join an employer hiring in ${job.location} as a ${role}. Deliver dependable results, collaborate with the wider team, and follow local professional, quality, and workplace safety requirements.`;
    }

    return `Work remotely with a distributed team as a ${role}. Deliver clear, reliable outcomes, document progress, communicate proactively across time zones, and handle customer and company information responsibly.`;
}

async function runSeedJobs() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not configured.');
    }

    await mongoose.connect(process.env.MONGO_URI);

    const staff = await Staff.findOne().sort({ _id: 1 });
    const postedBy = staff ? staff._id : new mongoose.Types.ObjectId();

    if (!staff) {
        console.warn('No Staff document found; using a placeholder postedBy ObjectId.');
    }

    const jobs = jobListings.map((job, index) => {
        const { categoryIndex, ...listing } = job;
        const scheduledFields = getScheduledJobFields(index);

        return {
            ...listing,
            ...scheduledFields,
            workMode: job.category === 'Global Remote & Freelance' || job.location.includes('Remote')
                ? 'remote'
                : 'on-site',
            employmentType: getEmploymentTypeForJob(job),
            ...getJobRequirements(job.title),
            updatedAt: scheduledFields.createdAt,
            ...ACTIVE_JOB_STATUS_FIELDS,
            description: getDescription(job),
            salary: getCompensation(job),
            jobType: getJobType(job),
            requirements: [`Experience relevant to ${job.title.toLowerCase()}`, 'Strong communication and teamwork skills'],
            postedBy,
        };
    });

    await Job.deleteMany();
    const insertedJobs = await Job.insertMany(jobs, { timestamps: false });
    console.log(`Inserted ${insertedJobs.length} jobs.`);

    await mongoose.disconnect();
    process.exit(0);
}

runSeedJobs().catch(async (error) => {
    console.error('Failed to seed jobs:', error);

    if (mongoose.connection.readyState !== 0) {
        try {
            await mongoose.disconnect();
        } catch (disconnectError) {
            console.error('Failed to disconnect from MongoDB:', disconnectError);
        }
    }

    process.exitCode = 1;
});
