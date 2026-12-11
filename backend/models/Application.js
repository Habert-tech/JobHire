const mongoose = require('mongoose');

const APPLICATION_STATUSES = Object.freeze([
    'pending',
    'shortlisted',
    'interview',
    'hired',
    'rejected'
]);

const INTERVIEW_TYPES = Object.freeze(['on-site', 'video', 'phone']);
const INTERVIEW_STATUSES = Object.freeze(['scheduled', 'completed', 'cancelled']);

const interviewSchema = new mongoose.Schema({
    date: {
        type: Date,
        required: true
    },
    time: {
        type: String,
        required: true,
        match: /^([01]\d|2[0-3]):[0-5]\d$/
    },
    type: {
        type: String,
        enum: INTERVIEW_TYPES,
        required: true
    },
    locationOrLink: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ''
    },
    instructions: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ''
    },
    status: {
        type: String,
        enum: INTERVIEW_STATUSES,
        default: 'scheduled'
    }
}, { _id: false });

const applicationSchema = new mongoose.Schema({
    job: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Job',
        required: true
    },
    applicant: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        required: true
    },
    resumeUrl: {
        type: String,
        required: true
    },
    resumeStorageKey: {
        type: String,
        required: true,
        select: false
    },
    coverLetter: {
        type: String,
        trim: true,
        maxlength: 5000,
        default: ''
    },
    status: {
        type: String,
        enum: APPLICATION_STATUSES,
        default: 'pending'
    },
    employerNote: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ''
    },
    withdrawnAt: {
        type: Date,
        default: undefined
    },
    recruiterNotes: {
        type: String,
        trim: true,
        maxlength: 5000,
        default: '',
        select: false
    },
    interview: {
        type: interviewSchema,
        default: undefined
    }
}, {
    timestamps: true
});

applicationSchema.index({ job: 1, applicant: 1 }, { unique: true });

module.exports = mongoose.model('Application', applicationSchema);
module.exports.STATUSES = APPLICATION_STATUSES;
module.exports.INTERVIEW_TYPES = INTERVIEW_TYPES;
module.exports.INTERVIEW_STATUSES = INTERVIEW_STATUSES;
