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
                    'Cite each factual job recommendation using only its supplied sourceId. Do not create job cards; the application renders cards from verified source records.'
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
