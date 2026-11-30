const mongoose = require('mongoose');
const Application = require('../../models/Application');
const Job = require('../../models/Job');
const { AIServiceError } = require('../services/providerClient');
const { generateStructuredResponse } = require('../services/llmService');
const {
    buildApplicantSummaryPrompt,
    buildInterviewQuestionsPrompt,
    buildJobDescriptionPrompt,
    buildSkillsPrompt
} = require('../prompts/employerPrompts');

async function draftJobDescription(args, context) {
    if (args.jobId) {
        if (!mongoose.isValidObjectId(args.jobId)) {
            throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
        }
        const job = await Job.findOne({ _id: args.jobId, postedBy: context.userId });
        if (!job) throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    return generateStructuredResponse({
        ...buildJobDescriptionPrompt({
            title: args.title,
            company: args.company || '',
            location: args.location || '',
            employmentType: args.employmentType || '',
            workMode: args.workMode || '',
            jobBrief: args.jobBrief
        }),
        role: 'employer',
        actorId: context.userId,
        purpose: 'tool'
    });
}

async function extractRequiredSkills(args, context) {
    if (args.jobId) {
        if (!mongoose.isValidObjectId(args.jobId)) {
            throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
        }
        const job = await Job.findOne({ _id: args.jobId, postedBy: context.userId });
        if (!job) throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    return generateStructuredResponse({
        ...buildSkillsPrompt(args.text),
        role: 'employer',
        actorId: context.userId,
        purpose: 'tool'
    });
}

async function summarizeJobApplicants(args, context) {
    if (!mongoose.isValidObjectId(args.jobId)) {
        throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    const job = await Job.findOne({ _id: args.jobId, postedBy: context.userId });
    if (!job) throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');

    const applications = await Application.find({ job: job._id })
        .select('status applicant')
        .populate('applicant', 'skills')
        .limit(200);
    const statuses = {};
    const skills = {};
    for (const application of applications) {
        statuses[application.status] = (statuses[application.status] || 0) + 1;
        for (const skill of application.applicant?.skills || []) {
            const name = skill.trim();
            if (name) skills[name] = (skills[name] || 0) + 1;
        }
    }
    return generateStructuredResponse({
        ...buildApplicantSummaryPrompt({
            jobTitle: job.title,
            totalApplications: applications.length,
            statuses,
            frequentlyListedSkills: Object.entries(skills)
                .sort((left, right) => right[1] - left[1])
                .slice(0, 20)
                .map(([skill, count]) => ({ skill, count }))
        }),
        role: 'employer',
        actorId: context.userId,
        purpose: 'tool'
    });
}

async function generateInterviewQuestions(args, context) {
    let job = null;
    if (args.jobId) {
        if (!mongoose.isValidObjectId(args.jobId)) {
            throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
        }
        job = await Job.findOne({ _id: args.jobId, postedBy: context.userId });
        if (!job) throw new AIServiceError('Owned vacancy not found.', 404, 'JOB_NOT_FOUND');
    }
    const prompt = buildInterviewQuestionsPrompt({
        job: job
            ? {
                title: job.title,
                description: job.description,
                skills: job.skills || [],
                requirements: job.requirements || []
            }
            : { description: args.jobDescription, requiredSkills: args.requiredSkills || [] },
        applicantSummary: null
    });
    return generateStructuredResponse({
        ...prompt,
        role: 'employer',
        actorId: context.userId,
        purpose: 'tool'
    });
}

module.exports = {
    draftJobDescription,
    extractRequiredSkills,
    summarizeJobApplicants,
    generateInterviewQuestions
};
