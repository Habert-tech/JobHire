const mongoose = require('mongoose');

const REPORT_REASONS = Object.freeze([
    'duplicate',
    'fraud',
    'misleading',
    'expired',
    'incorrect_information',
    'other'
]);

const jobReportSchema = new mongoose.Schema({
    job: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Job',
        required: true
    },
    reporter: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        required: true
    },
    reason: {
        type: String,
        enum: REPORT_REASONS,
        required: true
    },
    details: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ''
    },
    reviewNotes: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ''
    },
    status: {
        type: String,
        enum: ['pending', 'reviewed', 'dismissed', 'actioned'],
        default: 'pending'
    }
}, { timestamps: true });

jobReportSchema.index({ job: 1, reporter: 1 }, { unique: true });
jobReportSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('JobReport', jobReportSchema);
module.exports.REASONS = REPORT_REASONS;
