const { evaluateStructuredOutput } = require('../evaluators/outputEvaluator');
const { RESPONSE_SCHEMAS } = require('../prompts/schemas');
const {
    AIServiceError,
    postJsonWithRetry,
    postGeminiJsonWithFallback
} = require('./providerClient');
const { logAIUsage } = require('./usageLogger');

function getLLMConfig() {
    const provider = (
        process.env.AI_PROVIDER
        || process.env.AI_LLM_PROVIDER
        || 'openrouter'
    ).toLowerCase();
    if (provider === 'gemini') {
        const apiKey = process.env.GEMINI_API_KEY || process.env.AI_LLM_API_KEY;
        if (!apiKey) {
            throw new AIServiceError('AI text generation is not configured.', 503, 'AI_LLM_NOT_CONFIGURED');
        }
        return {
            apiKey,
            provider,
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
            model: process.env.AI_MODEL || process.env.AI_LLM_MODEL || 'gemini-3.8-flash'
        };
    }

    if (provider === 'openrouter') {
        const apiKey = process.env.OPENROUTER_API_KEY;
        if (!apiKey) {
            throw new AIServiceError('AI text generation is not configured.', 503, 'AI_LLM_NOT_CONFIGURED');
        }
        return {
            apiKey,
            provider,
            baseUrl: 'https://openrouter.ai/api/v1',
            model: process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini'
        };
    }

    const providerApiKey = provider === 'openai'
        ? process.env.OPENAI_API_KEY
        : process.env.OPENROUTER_API_KEY;
    const apiKey = process.env.AI_LLM_API_KEY
        || providerApiKey
        || process.env.OPENROUTER_API_KEY
        || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        throw new AIServiceError('AI text generation is not configured.', 503, 'AI_LLM_NOT_CONFIGURED');
    }
    return {
        apiKey,
        provider,
        baseUrl: (
            process.env.AI_LLM_BASE_URL
            || (provider === 'openai' ? 'https://api.openai.com/v1' : 'https://openrouter.ai/api/v1')
        ).replace(/\/+$/, ''),
        model: process.env.AI_LLM_MODEL
            || process.env.AI_MODEL
            || (provider === 'openai' ? 'gpt-4o-mini' : 'openai/gpt-4o-mini')
    };
}

function parseJsonContent(content) {
    if (typeof content !== 'string' || !content.trim()) {
        throw new AIServiceError('AI provider returned an empty response.', 502, 'AI_OUTPUT_EMPTY');
    }
    const trimmedContent = content.trim();
    const fencedJson = trimmedContent.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    const jsonContent = fencedJson ? fencedJson[1].trim() : trimmedContent;
    try {
        return JSON.parse(jsonContent);
    } catch (error) {
        throw new AIServiceError('AI provider returned invalid structured output.', 502, 'AI_OUTPUT_INVALID');
    }
}

function buildGeminiRequest(messages) {
    const systemMessages = messages
        .filter((message) => message.role === 'system')
        .map((message) => message.content)
        .filter((content) => typeof content === 'string' && content.trim());
    const contents = messages
        .filter((message) => message.role !== 'system'
            && typeof message.content === 'string'
            && message.content.trim())
        .map((message) => ({
            role: message.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: message.content }]
        }));
    if (!contents.length) {
        throw new AIServiceError(
            'AI request has no non-empty conversation messages.',
            400,
            'AI_INPUT_INVALID'
        );
    }

    return {
        ...(systemMessages.length
            ? { systemInstruction: { parts: [{ text: systemMessages.join('\n') }] } }
            : {}),
        contents,
        generationConfig: { responseMimeType: 'application/json' }
    };
}

function extractGeminiText(response) {
    const parts = response.data?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) {
        return undefined;
    }
    const text = parts
        .filter((part) => part && !part.thought && typeof part.text === 'string')
        .map((part) => part.text)
        .join('');
    return text || undefined;
}

async function generateStructuredResponse({
    messages,
    schemaName,
    role = 'guest',
    actorId,
    purpose = 'tool',
    validationContext = {}
}) {
    const config = getLLMConfig();
    const schema = RESPONSE_SCHEMAS[schemaName];
    if (!schema) {
        throw new TypeError(`Unknown AI output schema: ${schemaName}`);
    }

    const startedAt = Date.now();
    let responseUsage = {};
    let outcome = 'success';
    let errorCode = '';
    let usedModel = config.model;
    try {
        const isGemini = config.provider === 'gemini';
        let response;
        if (isGemini) {
            const result = await postGeminiJsonWithFallback({
                baseUrl: config.baseUrl,
                model: config.model,
                headers: { 'x-goog-api-key': config.apiKey, 'Content-Type': 'application/json' },
                payload: buildGeminiRequest(messages)
            });
            response = result.response;
            usedModel = result.model;
        } else {
            response = await postJsonWithRetry(
                `${config.baseUrl}/chat/completions`,
                { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
                {
                    model: config.model,
                    messages,
                    response_format: { type: 'json_object' },
                    temperature: 0.2
                }
            );
        }
        responseUsage = isGemini
            ? {
                prompt_tokens: response.data?.usageMetadata?.promptTokenCount,
                completion_tokens: response.data?.usageMetadata?.candidatesTokenCount
            }
            : response.data?.usage || {};
        const content = isGemini
            ? extractGeminiText(response)
            : response.data?.choices?.[0]?.message?.content;
        const output = parseJsonContent(content);
        const evaluation = evaluateStructuredOutput(schemaName, output, validationContext);
        if (!evaluation.valid) {
            throw new AIServiceError(
                `AI response failed validation: ${evaluation.errors.join('; ')}`,
                502,
                'AI_OUTPUT_INVALID'
            );
        }
        return output;
    } catch (error) {
        outcome = 'failure';
        errorCode = error.providerErrorCode
            ? `${error.providerStatusCode ? `HTTP_${error.providerStatusCode}_` : ''}${error.providerErrorCode}`
            : error.code || 'AI_REQUEST_FAILED';
        throw error;
    } finally {
        await logAIUsage({
            actorId,
            role,
            purpose,
            provider: config.provider,
            model: usedModel,
            promptTokens: responseUsage.prompt_tokens,
            completionTokens: responseUsage.completion_tokens,
            latencyMs: Date.now() - startedAt,
            outcome,
            errorCode
        });
    }
}

module.exports = {
    getLLMConfig,
    generateStructuredResponse,
    parseJsonContent,
    buildGeminiRequest,
    extractGeminiText
};
