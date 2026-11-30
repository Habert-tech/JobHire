const { buildSystemPrompt } = require('./systemPrompts');
const { RESPONSE_SCHEMAS } = require('./schemas');

function buildJobDescriptionPrompt(brief) {
    return {
        schemaName: 'jobDescription',
        schema: RESPONSE_SCHEMAS.jobDescription,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt(
                    'employer',
                    'Draft text only. Do not invent compensation, benefits, requirements, deadlines, or company claims. Mark missing facts in caveats. A human employer must review and save any draft.'
                )
            },
            {
                role: 'user',
                content: JSON.stringify({ task: 'Draft a clear, inclusive vacancy description from this employer-provided brief.', brief, outputSchema: RESPONSE_SCHEMAS.jobDescription })
            }
        ]
    };
}

function buildSkillsPrompt(text) {
    return {
        schemaName: 'skills',
        schema: RESPONSE_SCHEMAS.skills,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt('employer', 'Extract only skills explicitly supported by the supplied text. Do not add inferred requirements.')
            },
            {
                role: 'user',
                content: JSON.stringify({ task: 'Extract required skills from this draft vacancy.', text, outputSchema: RESPONSE_SCHEMAS.skills })
            }
        ]
    };
}

function buildInterviewQuestionsPrompt({ job, applicantSummary }) {
    return {
        schemaName: 'interviewQuestions',
        schema: RESPONSE_SCHEMAS.interviewQuestions,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt(
                    'employer',
                    'Generate job-related questions only. Do not rank candidates, recommend hiring decisions, or infer protected traits. A human interviewer selects and asks questions.'
                )
            },
            {
                role: 'user',
                content: JSON.stringify({
                    task: 'Draft structured, job-related interview questions for human review.',
                    job,
                    applicantSummary,
                    outputSchema: RESPONSE_SCHEMAS.interviewQuestions
                })
            }
        ]
    };
}

function buildApplicantSummaryPrompt(summary) {
    return {
        schemaName: 'applicantSummary',
        schema: RESPONSE_SCHEMAS.applicantSummary,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt(
                    'employer',
                    'Summarize only aggregate, anonymized profile-skill and application-status data. Never make a shortlist, rejection, or hiring recommendation.'
                )
            },
            {
                role: 'user',
                content: JSON.stringify({ task: 'Summarize the aggregate application information for human review.', summary, outputSchema: RESPONSE_SCHEMAS.applicantSummary })
            }
        ]
    };
}

module.exports = {
    buildJobDescriptionPrompt,
    buildSkillsPrompt,
    buildInterviewQuestionsPrompt,
    buildApplicantSummaryPrompt
};
