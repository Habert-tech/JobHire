const jobSeekerTools = require('./jobSeekerTools');
const employerTools = require('./employerTools');
const adminTools = require('./adminTools');
const { validateJsonSchema, evaluateToolPermission } = require('../evaluators/outputEvaluator');
const { AIServiceError } = require('../services/providerClient');
const { EMPLOYMENT_TYPES } = require('../../utils/jobEmploymentTypes');

const EMPTY_INPUT = { type: 'object', properties: {}, additionalProperties: false };
const TOOL_DEFINITIONS = Object.freeze({
    searchJobs: {
        description: 'Search current public vacancies using structured filters.',
        roles: ['jobseeker'],
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                keyword: { type: 'string', maxLength: 120 },
                location: { type: 'string', maxLength: 120 },
                workMode: { type: 'string', enum: ['on-site', 'remote', 'hybrid'] },
                employmentType: {
                    type: 'string',
                    enum: EMPLOYMENT_TYPES
                },
                limit: { type: 'integer', minimum: 1, maximum: 10 }
            }
        },
        handler: jobSeekerTools.searchJobs
    },
    getJobDetails: {
        description: 'Read details for one currently public vacancy.',
        roles: ['jobseeker'],
        inputSchema: {
            type: 'object',
            required: ['jobId'],
            additionalProperties: false,
            properties: { jobId: { type: 'string', minLength: 24, maxLength: 24 } }
        },
        handler: jobSeekerTools.getJobDetails
    },
    getUserApplications: {
        description: 'Read the authenticated candidate’s own applications only.',
        roles: ['jobseeker'],
        inputSchema: EMPTY_INPUT,
        handler: jobSeekerTools.getUserApplications
    },
    getSavedJobs: {
        description: 'Read the authenticated candidate’s own saved public vacancies.',
        roles: ['jobseeker'],
        inputSchema: EMPTY_INPUT,
        handler: jobSeekerTools.getSavedJobs
    },
    analyzeResumeGap: {
        description: 'Analyze candidate-supplied resume text against one public vacancy; the candidate reviews suggestions.',
        roles: ['jobseeker'],
        inputSchema: {
            type: 'object',
            required: ['jobId', 'resumeText'],
            additionalProperties: false,
            properties: {
                jobId: { type: 'string', minLength: 24, maxLength: 24 },
                resumeText: { type: 'string', minLength: 1, maxLength: 12000 }
            }
        },
        handler: jobSeekerTools.analyzeResumeGap
    },
    getJobRecommendations: {
        description: 'Explain public vacancy suggestions using the authenticated candidate’s profile preferences.',
        roles: ['jobseeker'],
        inputSchema: EMPTY_INPUT,
        handler: jobSeekerTools.getJobRecommendations
    },
    draftJobDescription: {
        description: 'Draft employer-provided job details for human review; does not create or publish a vacancy.',
        roles: ['employer'],
        inputSchema: {
            type: 'object',
            required: ['title', 'jobBrief'],
            additionalProperties: false,
            properties: {
                jobId: { type: 'string', minLength: 24, maxLength: 24 },
                title: { type: 'string', minLength: 1, maxLength: 160 },
                company: { type: 'string', maxLength: 160 },
                location: { type: 'string', maxLength: 200 },
                employmentType: { type: 'string', maxLength: 40 },
                workMode: { type: 'string', maxLength: 30 },
                jobBrief: { type: 'string', minLength: 1, maxLength: 6000 }
            }
        },
        handler: employerTools.draftJobDescription
    },
    extractRequiredSkills: {
        description: 'Extract explicitly stated skills from an employer-owned vacancy or draft text.',
        roles: ['employer'],
        inputSchema: {
            type: 'object',
            required: ['text'],
            additionalProperties: false,
            properties: {
                jobId: { type: 'string', minLength: 24, maxLength: 24 },
                text: { type: 'string', minLength: 1, maxLength: 6000 }
            }
        },
        handler: employerTools.extractRequiredSkills
    },
    summarizeJobApplicants: {
        description: 'Summarize anonymized aggregate skill and status information for an employer-owned job.',
        roles: ['employer'],
        inputSchema: {
            type: 'object',
            required: ['jobId'],
            additionalProperties: false,
            properties: { jobId: { type: 'string', minLength: 24, maxLength: 24 } }
        },
        handler: employerTools.summarizeJobApplicants
    },
    generateInterviewQuestions: {
        description: 'Draft job-related interview questions for human review; makes no hiring decisions.',
        roles: ['employer'],
        inputSchema: {
            type: 'object',
            required: ['jobDescription'],
            additionalProperties: false,
            properties: {
                jobId: { type: 'string', minLength: 24, maxLength: 24 },
                jobDescription: { type: 'string', minLength: 1, maxLength: 6000 },
                requiredSkills: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 100 } }
            }
        },
        handler: employerTools.generateInterviewQuestions
    },
    getPlatformStatistics: {
        description: 'Read aggregate platform counts; admin role only.',
        roles: ['admin'],
        inputSchema: EMPTY_INPUT,
        handler: adminTools.getPlatformStatistics
    },
    getPendingModerationQueue: {
        description: 'Read pending organization, vacancy, and report moderation items; admin role only.',
        roles: ['admin'],
        inputSchema: EMPTY_INPUT,
        handler: adminTools.getPendingModerationQueue
    }
});

function getToolDefinitionsForRole(role) {
    const normalizedRole = role === 'student' ? 'jobseeker' : role;
    return Object.entries(TOOL_DEFINITIONS)
        .filter(([name, definition]) => evaluateToolPermission(normalizedRole, name, TOOL_DEFINITIONS))
        .map(([name, definition]) => ({
            name,
            description: definition.description,
            inputSchema: definition.inputSchema
        }));
}

async function executeTool(toolName, input, context) {
    const definition = TOOL_DEFINITIONS[toolName];
    if (!definition || !evaluateToolPermission(context.role, toolName, TOOL_DEFINITIONS)) {
        throw new AIServiceError('This AI tool is not available for your role.', 403, 'AI_TOOL_FORBIDDEN');
    }
    const args = input === undefined ? {} : input;
    const errors = validateJsonSchema(args, definition.inputSchema);
    if (errors.length) {
        throw new AIServiceError(`Invalid tool input: ${errors.join('; ')}`, 400, 'AI_TOOL_INPUT_INVALID');
    }
    return definition.handler(args, context);
}

module.exports = {
    TOOL_DEFINITIONS,
    getToolDefinitionsForRole,
    executeTool
};
