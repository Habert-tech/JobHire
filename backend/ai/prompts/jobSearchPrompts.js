const { buildSystemPrompt } = require('./systemPrompts');
const { RESPONSE_SCHEMAS } = require('./schemas');

function buildJobSearchPrompt(question, sources) {
    return {
        schemaName: 'jobSearch',
        schema: RESPONSE_SCHEMAS.jobSearch,
        messages: [
            {
                role: 'system',
                content: buildSystemPrompt(
                    'guest',
                    'Use only the supplied public job and career-resource sources for factual claims. Cite sourceIds for factual recommendations. Job cards are rendered separately from verified records. If the question is unrelated to job search or career guidance, politely explain the assistant scope instead of inventing an answer.'
                )
            },
            {
                role: 'user',
                content: JSON.stringify({
                    task: 'Answer the job or career question using the following public sources.',
                    question,
                    sources: sources.map(({ id, type, title, content }) => ({ id, type, title, content })),
                    outputSchema: RESPONSE_SCHEMAS.jobSearch
                })
            }
        ]
    };
}

module.exports = { buildJobSearchPrompt };
