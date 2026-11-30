const { buildSystemPrompt } = require('./systemPrompts');
const { RESPONSE_SCHEMAS } = require('./schemas');

function buildResumeAnalysisPrompt({ resumeText, job }) {
    return {
        schemaName: 'resumeAnalysis',
        schema: RESPONSE_SCHEMAS.resumeAnalysis,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt(
                    'jobseeker',
                    'Analyze only the candidate-supplied resume text and published job facts. Extracted details are suggestions for the candidate to review, not verified claims. Do not infer protected traits or predict hiring outcomes.'
                )
            },
            {
                role: 'user',
                content: JSON.stringify({
                    task: 'Identify explicitly supported skills, summarize relevant experience, and list possible gaps against this published vacancy.',
                    resumeText,
                    job,
                    candidateReviewRequired: true,
                    outputSchema: RESPONSE_SCHEMAS.resumeAnalysis
                })
            }
        ]
    };
}

function buildRecommendationPrompt({ profile, jobs }) {
    return {
        schemaName: 'jobSearch',
        schema: RESPONSE_SCHEMAS.jobSearch,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt(
                    'jobseeker',
                    'Explain matches using only profile preferences and supplied public job facts. Recommendations are suggestions, not hiring probabilities. Cite jobs using only supplied sourceIds.'
                )
            },
            {
                role: 'user',
                content: JSON.stringify({
                    task: 'Explain why these public vacancies may fit the candidate profile.',
                    profile,
                    sources: jobs.map(({ id, title, content }) => ({ id, title, content })),
                    outputSchema: RESPONSE_SCHEMAS.jobSearch
                })
            }
        ]
    };
}

module.exports = { buildResumeAnalysisPrompt, buildRecommendationPrompt };
