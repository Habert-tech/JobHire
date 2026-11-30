const mongoose = require('mongoose');

const aiUsageLogSchema = new mongoose.Schema({
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        default: null
    },
    role: {
        type: String,
        trim: true,
        maxlength: 30,
        default: 'guest'
    },
    purpose: {
        type: String,
        required: true,
        enum: ['chat', 'tool', 'resume_analysis', 'recommendation', 'embedding', 'ingestion']
    },
    provider: {
        type: String,
        required: true,
        maxlength: 80
    },
    model: {
        type: String,
        required: true,
        maxlength: 160
    },
    promptTokens: {
        type: Number,
        min: 0,
        default: null
    },
    completionTokens: {
        type: Number,
        min: 0,
        default: null
    },
    latencyMs: {
        type: Number,
        min: 0,
        required: true
    },
    outcome: {
        type: String,
        enum: ['success', 'failure'],
        required: true
    },
    errorCode: {
        type: String,
        maxlength: 80,
        default: ''
    }
}, { timestamps: true });

aiUsageLogSchema.index({ createdAt: -1 });
aiUsageLogSchema.index({ actor: 1, createdAt: -1 });

module.exports = mongoose.model('AIUsageLog', aiUsageLogSchema);
