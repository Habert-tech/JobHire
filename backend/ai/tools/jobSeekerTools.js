const mongoose = require('mongoose');
const Application = require('../../models/Application');
const Job = require('../../models/Job');
const Organization = require('../../models/Organization');
const Staff = require('../../models/Staff');
const { buildJobSearchFilter, getJobSort, parseJobSearchQuery } = require('../../utils/jobDiscovery');
const { isPublicJob } = require('../../utils/jobLifecycle');
const { AIServiceError } = require('../services/providerClient');
const { generateStructuredResponse } = require('../services/llmService');
const { buildRecommendationPrompt, buildResumeAnalysisPrompt } = require('../prompts/resumePrompts');
const { formatJobContent, publicJobCard } = require('../rag/knowledgeBase');

function getPublicJobFilter(filters, now) {
    return Organization.distinct('_id', { verificationStatus: 'verified' })
        .then((organizationIds) => buildJobSearchFilter(filters, now, organizationIds));
}

async function findPublicJobs(filters, limit) {
    const now = new Date();
    const filter = await getPublicJobFilter(filters, now);
    const jobs = await Job.find(filter)
        .sort(getJobSort(filters.sort))
        .limit(limit)
        .populate('organization', 'verificationStatus');
    return jobs.filter((job) => isPublicJob(job, now));
}

async function searchJobs(args) {
    const filters = parseJobSearchQuery({
        page: '1',
        limit: String(args.limit || 5),
        sort: 'newest',
        keyword: args.keyword || '',
        location: args.location || '',
        workMode: args.workMode || '',
        employmentType: args.employmentType || ''
    });
    const jobs = await findPublicJobs(filters, filters.limit);
    return { jobs: jobs.map(publicJobCard) };
}

async function getJobDetails(args) {
    if (!mongoose.isValidObjectId(args.jobId)) {
        throw new AIServiceError('Public vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    const job = await Job.findById(args.jobId).populate('organization', 'verificationStatus');
    if (!job || !isPublicJob(job)) {
        throw new AIServiceError('Public vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    const card = publicJobCard(job);
    return {
        job: {
            ...card,
            description: job.description || '',
            skills: Array.isArray(job.skills) ? job.skills : [],
            requirements: Array.isArray(job.requirements) ? job.requirements : [],
            remoteEligibility: job.remoteEligibility || null
        }
    };
}

async function getUserApplications(args, context) {
    const applications = await Application.find({ applicant: context.userId })
        .select('job status createdAt updatedAt coverLetter')
        .populate('job', 'title company location workMode employmentType publicationStatus status')
        .sort({ createdAt: -1 })
        .limit(50);
    return {
        applications: applications.map((application) => ({
            id: String(application._id),
            status: application.status,
            createdAt: application.createdAt,
            coverLetter: application.coverLetter || '',
            job: application.job
        }))
    };
}

async function getSavedJobs(args, context) {
    const user = await Staff.findById(context.userId).select('savedJobs');
    if (!user) {
        throw new AIServiceError('Candidate profile not found.', 404, 'CANDIDATE_NOT_FOUND');
    }
    const savedIds = Array.isArray(user.savedJobs) ? user.savedJobs : [];
    if (!savedIds.length) return { jobs: [] };
    const jobs = await Job.find({ _id: { $in: savedIds } })
        .populate('organization', 'verificationStatus');
    return { jobs: jobs.filter((job) => isPublicJob(job)).map(publicJobCard) };
}

function safeJobForAnalysis(job) {
    return {
        ...publicJobCard(job),
        description: job.description || '',
        skills: Array.isArray(job.skills) ? job.skills : [],
        requirements: Array.isArray(job.requirements) ? job.requirements : []
    };
}

async function analyzeResumeGap(args, context) {
    if (!mongoose.isValidObjectId(args.jobId)) {
        throw new AIServiceError('Public vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    const job = await Job.findById(args.jobId).populate('organization', 'verificationStatus');
    if (!job || !isPublicJob(job)) {
        throw new AIServiceError('Public vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    const prompt = buildResumeAnalysisPrompt({
        resumeText: args.resumeText.trim(),
        job: safeJobForAnalysis(job)
    });
    return generateStructuredResponse({
        ...prompt,
        role: 'jobseeker',
        actorId: context.userId,
        purpose: 'resume_analysis'
    });
}

function scoreJob(job, profile) {
    const profileSkills = new Set((profile.skills || []).map((skill) => skill.toLowerCase()));
    const jobSkills = (job.skills || []).map((skill) => skill.toLowerCase());
    const matchedSkills = jobSkills.filter((skill) => profileSkills.has(skill));
    const locationMatch = Boolean(
        profile.location
        && [job.location, job.country, job.county, job.city, job.settlement]
            .some((value) => typeof value === 'string'
                && value.toLowerCase().includes(profile.location.toLowerCase()))
    );
    const modeMatch = !profile.workModePreference
        || profile.workModePreference === 'any'
        || profile.workModePreference === job.workMode;
    return { matchedSkills, locationMatch, modeMatch, score: matchedSkills.length * 3 + Number(locationMatch) + Number(modeMatch) };
}

async function getJobRecommendations(args, context) {
    const profile = await Staff.findById(context.userId)
        .select('skills location workModePreference headline');
    if (!profile) {
        throw new AIServiceError('Candidate profile not found.', 404, 'CANDIDATE_NOT_FOUND');
    }
    const filters = parseJobSearchQuery({ page: '1', limit: '50', sort: 'newest' });
    const jobs = await findPublicJobs(filters, 50);
    const ranked = jobs
        .map((job) => ({ job, match: scoreJob(job, profile) }))
        .sort((left, right) => right.match.score - left.match.score)
        .slice(0, 5);
    if (!ranked.length) {
        return { answer: 'No currently published vacancies are available to compare.', recommendations: [] };
    }
    const prompt = buildRecommendationPrompt({
        profile: {
            skills: profile.skills || [],
            location: profile.location || '',
            workModePreference: profile.workModePreference || 'any'
        },
        jobs: ranked.map(({ job }) => ({
            id: String(job._id),
            title: job.title,
            content: formatJobContent(job)
        }))
    });
    const output = await generateStructuredResponse({
        ...prompt,
        role: 'jobseeker',
        actorId: context.userId,
        purpose: 'recommendation',
        validationContext: { allowedSourceIds: ranked.map(({ job }) => String(job._id)) }
    });
    const cited = new Set(output.sourceIds);
    return {
        answer: output.answer,
        recommendations: ranked
            .filter(({ job }) => cited.has(String(job._id)))
            .map(({ job, match }) => ({
                job: publicJobCard(job),
                basis: {
                    matchedSkills: match.matchedSkills,
                    locationMatch: match.locationMatch,
                    workModeMatch: match.modeMatch
                }
            }))
    };
}

module.exports = {
    searchJobs,
    getJobDetails,
    getUserApplications,
    getSavedJobs,
    analyzeResumeGap,
    getJobRecommendations
};
