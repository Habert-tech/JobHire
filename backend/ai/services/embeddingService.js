const { AIServiceError, postJsonWithRetry } = require('./providerClient');
const { logAIUsage } = require('./usageLogger');

let localPipelinePromise;

async function localEmbedding(text) {
    if (!localPipelinePromise) {
        localPipelinePromise = import('@xenova/transformers')
            .then(({ pipeline }) => pipeline(
                'feature-extraction',
                process.env.AI_LOCAL_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2'
            ));
    }
    const pipeline = await localPipelinePromise;
    const output = await pipeline(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
}

async function remoteEmbedding(text) {
    const apiKey = process.env.AI_EMBEDDING_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        throw new AIServiceError('Embedding provider is not configured.', 503, 'AI_EMBEDDING_NOT_CONFIGURED');
    }
    const baseUrl = (process.env.AI_EMBEDDING_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const model = process.env.AI_EMBEDDING_MODEL || 'text-embedding-3-small';
    const response = await postJsonWithRetry(
        `${baseUrl}/embeddings`,
        { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        { model, input: text }
    );
    const embedding = response.data?.data?.[0]?.embedding;
    if (!Array.isArray(embedding)) {
        throw new AIServiceError('Embedding provider returned an invalid vector.', 502, 'AI_EMBEDDING_INVALID');
    }
    return { embedding, provider: 'openai-compatible', model };
}

async function getEmbedding(text, options = {}) {
    const provider = process.env.AI_EMBEDDING_PROVIDER || 'local';
    const model = process.env.AI_LOCAL_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2';
    const startedAt = Date.now();
    let outcome = 'success';
    let errorCode = '';
    let embedding;
    let providerName = provider;
    let modelName = model;
    try {
        if (typeof text !== 'string' || !text.trim()) {
            throw new TypeError('Embedding text must be a non-empty string');
        }
        if (provider === 'local') {
            embedding = await localEmbedding(text);
        } else if (provider === 'openai-compatible') {
            const result = await remoteEmbedding(text);
            embedding = result.embedding;
            providerName = result.provider;
            modelName = result.model;
        } else {
            throw new AIServiceError('Unsupported embedding provider.', 503, 'AI_EMBEDDING_PROVIDER_UNSUPPORTED');
        }
        if (!embedding.length || embedding.some((value) => !Number.isFinite(value))) {
            throw new AIServiceError('Embedding provider returned an invalid vector.', 502, 'AI_EMBEDDING_INVALID');
        }
        return embedding;
    } catch (error) {
        outcome = 'failure';
        errorCode = error.providerErrorCode
            ? `${error.providerStatusCode ? `HTTP_${error.providerStatusCode}_` : ''}${error.providerErrorCode}`
            : error.code || 'AI_EMBEDDING_ERROR';
        if (error instanceof AIServiceError) {
            if (error.code === 'AI_PROVIDER_ERROR' || error.code === 'AI_RATE_LIMITED') {
                throw new AIServiceError(
                    'Embedding provider is unavailable.',
                    503,
                    'AI_EMBEDDING_UNAVAILABLE',
                    {
                        statusCode: error.providerStatusCode,
                        errorCode: error.providerErrorCode,
                        reason: error.providerReason
                    }
                );
            }
            throw error;
        }
        if (error instanceof TypeError) throw error;
        throw new AIServiceError('Embedding service is unavailable.', 503, 'AI_EMBEDDING_UNAVAILABLE');
    } finally {
        if (options.logUsage) {
            await logAIUsage({
                actorId: options.actorId,
                role: options.role,
                purpose: 'embedding',
                provider: providerName,
                model: modelName,
                latencyMs: Date.now() - startedAt,
                outcome,
                errorCode
            });
        }
    }
}

module.exports = { getEmbedding };
