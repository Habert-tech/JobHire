const mongoose = require('mongoose');

const ACTIONS = Object.freeze([
    'VERIFY_ORGANIZATION',
    'REJECT_ORGANIZATION',
    'SUSPEND_ORGANIZATION',
    'APPROVE_JOB',
    'REJECT_JOB',
    'CLOSE_JOB',
    'SUSPEND_USER',
    'REACTIVATE_USER',
    'RESOLVE_REPORT'
]);

const TARGET_TYPES = Object.freeze(['User', 'Organization', 'Job', 'Report']);

const auditLogSchema = new mongoose.Schema({
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        required: true,
        index: true
    },
    action: {
        type: String,
        enum: ACTIONS,
        required: true
    },
    targetType: {
        type: String,
        enum: TARGET_TYPES,
        required: true
    },
    targetId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    reason: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ''
    }
}, { timestamps: true });

auditLogSchema.index({ createdAt: -1, _id: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
module.exports.ACTIONS = ACTIONS;
module.exports.TARGET_TYPES = TARGET_TYPES;
