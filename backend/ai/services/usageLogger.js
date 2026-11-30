const AIUsageLog = require('../../models/AIUsageLog');

async function logAIUsage(entry) {
    return AIUsageLog.create({
        actor: entry.actorId || null,
        role: entry.role || 'guest',
        purpose: entry.purpose,
        provider: entry.provider,
        model: entry.model,
        promptTokens: Number.isFinite(entry.promptTokens) ? entry.promptTokens : null,
        completionTokens: Number.isFinite(entry.completionTokens) ? entry.completionTokens : null,
        latencyMs: Math.max(0, Math.round(entry.latencyMs)),
        outcome: entry.outcome,
        errorCode: entry.errorCode || ''
    });
}

module.exports = { logAIUsage };
