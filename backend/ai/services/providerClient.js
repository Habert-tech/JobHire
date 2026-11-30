const axios = require('axios');

const GEMINI_FLASH_MODELS = Object.freeze([
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash'
]);

class AIServiceError extends Error {
    constructor(message, statusCode = 502, code = 'AI_PROVIDER_ERROR', providerDetails = {}) {
        super(message);
        this.name = 'AIServiceError';
        this.statusCode = statusCode;
        this.code = code;
        this.providerStatusCode = providerDetails.statusCode;
        this.providerErrorCode = providerDetails.errorCode;
        this.providerReason = providerDetails.reason;
    }
}

function sanitizeErrorCode(value) {
    if (typeof value !== 'string') {
        return '';
    }
    return value.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 64);
}

function isRetryable(error) {
    const status = error.response?.status;
    if (status === undefined || status === null) {
        return !['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(error.code);
    }
    return status === 429 || (status >= 500 && status <= 599);
}

function delay(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function delayWithJitter(attempt) {
    const ceiling = Math.min(200, 100 * (attempt + 1));
    return delay(Math.floor(ceiling / 2 + Math.random() * ceiling / 2));
}

async function postJsonWithRetry(url, headers, payload, options = {}) {
    const stopStatuses = options.stopStatuses || [];
    let lastError;
    let attempts = 0;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        attempts += 1;
        try {
            return await axios.post(url, payload, {
                headers,
                timeout: Number(process.env.AI_REQUEST_TIMEOUT_MS) || 30000
            });
        } catch (error) {
            lastError = error;
            if (attempt === 2
                || stopStatuses.includes(error.response?.status)
                || !isRetryable(error)) {
                break;
            }
            await delay(150 * (2 ** attempt));
        }
    }

    const rawStatus = lastError?.response?.status;
    const providerStatusCode = Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599
        ? rawStatus
        : undefined;
    const providerResponseError = lastError?.response?.data?.error;
    const providerMessage = typeof providerResponseError?.message === 'string'
        ? providerResponseError.message
        : '';
    const modelUnavailable = providerStatusCode === 404
        || (providerStatusCode === 400
            && /\bmodel\b.{0,100}\b(not found|not supported|unavailable|does not exist)\b/i
                .test(providerMessage));
    const providerErrorCode = sanitizeErrorCode(providerResponseError?.code)
        || sanitizeErrorCode(providerResponseError?.status)
        || sanitizeErrorCode(providerResponseError?.type)
        || sanitizeErrorCode(lastError?.code)
        || 'unknown';
    const providerReason = modelUnavailable
        ? 'model_unavailable'
        : providerStatusCode === 503
            ? 'provider_unavailable'
            : sanitizeErrorCode(providerResponseError?.status)
        || sanitizeErrorCode(providerResponseError?.type);
    const reason = providerReason
        || (['ECONNABORTED', 'ETIMEDOUT'].includes(lastError?.code)
            ? 'request_timeout'
            : providerStatusCode === 429
                ? 'rate_limited'
                : providerStatusCode >= 500
                    ? 'provider_server_error'
                    : providerStatusCode
                        ? 'provider_client_error'
                        : 'network_error');

    console.error('[AI Provider] Request failed', {
        httpStatus: providerStatusCode || 'unknown',
        errorCode: providerErrorCode,
        reason,
        attempts
    });

    throw new AIServiceError(
        'The AI provider could not complete the request.',
        502,
        providerStatusCode === 429 ? 'AI_RATE_LIMITED' : 'AI_PROVIDER_ERROR',
        { statusCode: providerStatusCode, errorCode: providerErrorCode, reason: providerReason }
    );
}

async function postGeminiJsonWithFallback({ baseUrl, model, headers, payload }) {
    const models = [
        model,
        ...GEMINI_FLASH_MODELS.filter((candidate) => candidate !== model)
    ];

    for (let index = 0; index < models.length; index += 1) {
        const attemptedModel = models[index];
        const url = `${baseUrl}/${encodeURIComponent(attemptedModel)}:generateContent`;
        try {
            const response = await postJsonWithRetry(url, headers, payload, { stopStatuses: [503] });
            return { response, model: attemptedModel };
        } catch (error) {
            const canFailOver = error instanceof AIServiceError
                && (error.providerStatusCode === 503 || error.providerReason === 'model_unavailable');
            if (!canFailOver || index === models.length - 1) {
                throw error;
            }
            const nextModel = models[index + 1];
            console.warn('[AI Provider] Gemini model fallback', {
                fromModel: attemptedModel,
                toModel: nextModel,
                httpStatus: error.providerStatusCode || 'unknown',
                reason: error.providerReason || 'model_unavailable'
            });
            await delayWithJitter(index);
        }
    }

    throw new AIServiceError('The AI provider could not complete the request.');
}

module.exports = {
    AIServiceError,
    postJsonWithRetry,
    postGeminiJsonWithFallback,
    GEMINI_FLASH_MODELS
};
