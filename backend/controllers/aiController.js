const { availableTools, runRequestedTool } = require('../ai/agents/assistantAgent');
const { buildJobSearchPrompt } = require('../ai/prompts/jobSearchPrompts');
const { retrieveContext } = require('../ai/rag/knowledgeBase');
const { AIServiceError } = require('../ai/services/providerClient');
const { generateStructuredResponse, getLLMConfig } = require('../ai/services/llmService');

function getUserId(req) {
    return req.user?._id || req.user?.id;
}

function logChatError(stage, error, statusCode) {
    const providerStatusCode = Number.isInteger(error?.providerStatusCode)
        ? error.providerStatusCode
        : undefined;
    const httpStatus = providerStatusCode
        || (Number.isInteger(error?.statusCode) ? error.statusCode : statusCode);
    const rawCode = error?.providerErrorCode || error?.code || 'AI_CHAT_ERROR';
    const errorCode = typeof rawCode === 'string'
        ? rawCode.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'AI_CHAT_ERROR'
        : 'AI_CHAT_ERROR';
    console.error('[AI Chat Error]', { stage, httpStatus, errorCode });
}

async function chat(req, res, next) {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 1200) {
        logChatError('validation', null, 400);
        return res.status(400).json({ message: 'A question of 1 to 1200 characters is required' });
    }
    let stage = 'configuration';
    try {
        getLLMConfig();
        stage = 'retrieval';
        const sources = await retrieveContext({ query: question, role: 'guest', limit: 8 });
        if (!sources.length) {
            return res.status(200).json({
                answer: 'I could not find a published vacancy or career resource that supports an answer.',
                citations: [],
                jobs: []
            });
        }
        stage = 'prompt_build';
        const prompt = buildJobSearchPrompt(question, sources);
        stage = 'generation';
        const output = await generateStructuredResponse({
            ...prompt,
            role: 'guest',
            purpose: 'chat',
            validationContext: { allowedSourceIds: sources.map((source) => source.id) }
        });
        stage = 'response_build';
        const cited = new Set(output.sourceIds);
        const citations = sources
            .filter((source) => cited.has(source.id))
            .map(({ id, type, title }) => ({ id, type, title }));
        const jobs = sources
            .filter((source) => source.type === 'job' && cited.has(source.id))
            .map(({ job }) => job);
        return res.status(200).json({ answer: output.answer, citations, jobs });
    } catch (error) {
        logChatError(stage, error, 500);
        if (error instanceof AIServiceError) {
            return res.status(error.statusCode).json({ message: error.message, code: error.code });
        }
        return next(error);
    }
}

async function listTools(req, res) {
    return res.status(200).json({ tools: availableTools(req.user?.role) });
}

async function invokeTool(req, res, next) {
    const toolName = req.params.toolName;
    const input = req.body?.arguments;
    try {
        const result = await runRequestedTool({
            role: req.user?.role,
            userId: getUserId(req),
            toolName,
            input
        });
        return res.status(200).json({ tool: toolName, result });
    } catch (error) {
        if (error instanceof AIServiceError) {
            return res.status(error.statusCode).json({ message: error.message, code: error.code });
        }
        return next(error);
    }
}

module.exports = { chat, listTools, invokeTool };
