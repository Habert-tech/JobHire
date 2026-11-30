const jobSearchResponse = {
    type: 'object',
    required: ['answer', 'sourceIds', 'suggestions'],
    additionalProperties: false,
    properties: {
        answer: { type: 'string', minLength: 1, maxLength: 1200 },
        sourceIds: {
            type: 'array',
            maxItems: 8,
            items: { type: 'string' }
        },
        suggestions: {
            type: 'array',
            maxItems: 5,
            items: { type: 'string', maxLength: 240 }
        }
    }
};

const resumeAnalysisResponse = {
    type: 'object',
    required: ['extractedSkills', 'experienceSummary', 'gaps', 'candidateReviewRequired', 'caveats'],
    additionalProperties: false,
    properties: {
        extractedSkills: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 100 } },
        experienceSummary: { type: 'string', maxLength: 1200 },
        gaps: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 300 } },
        candidateReviewRequired: { type: 'boolean' },
        caveats: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 300 } }
    }
};

const jobDescriptionResponse = {
    type: 'object',
    required: ['description', 'requiredSkills', 'caveats'],
    additionalProperties: false,
    properties: {
        description: { type: 'string', minLength: 1, maxLength: 6000 },
        requiredSkills: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 100 } },
        caveats: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 300 } }
    }
};

const skillsResponse = {
    type: 'object',
    required: ['skills'],
    additionalProperties: false,
    properties: {
        skills: { type: 'array', maxItems: 40, items: { type: 'string', minLength: 1, maxLength: 100 } }
    }
};

const interviewQuestionsResponse = {
    type: 'object',
    required: ['questions', 'caveats'],
    additionalProperties: false,
    properties: {
        questions: { type: 'array', minItems: 3, maxItems: 12, items: { type: 'string', minLength: 1, maxLength: 500 } },
        caveats: { type: 'array', maxItems: 5, items: { type: 'string', maxLength: 300 } }
    }
};

const applicantSummaryResponse = {
    type: 'object',
    required: ['summary', 'themes', 'limitations'],
    additionalProperties: false,
    properties: {
        summary: { type: 'string', minLength: 1, maxLength: 1200 },
        themes: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 250 } },
        limitations: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 250 } }
    }
};

const RESPONSE_SCHEMAS = Object.freeze({
    jobSearch: jobSearchResponse,
    resumeAnalysis: resumeAnalysisResponse,
    jobDescription: jobDescriptionResponse,
    skills: skillsResponse,
    interviewQuestions: interviewQuestionsResponse,
    applicantSummary: applicantSummaryResponse
});

module.exports = { RESPONSE_SCHEMAS };
