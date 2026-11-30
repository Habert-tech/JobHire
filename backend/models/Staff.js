const mongoose = require('mongoose');

const STAFF_ROLES = Object.freeze({
    JOBSEEKER: 'jobseeker',
    EMPLOYER: 'employer',
    ADMIN: 'admin'
});

const staffSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String
    },
    displayName: {
        type: String,
        trim: true
    },
    avatar: {
        type: String
    },
    googleId: {
        type: String,
        unique: true,
        sparse: true
    },
    facebookId: {
        type: String,
        unique: true,
        sparse: true
    },
    name: {
        type: String,
        default: 'New User'
    },
    department: {
        type: String,
        default: 'Unassigned'
    },
    role: {
        type: String,
        default: 'student',
        trim: true
    },
    accountStatus: {
        type: String,
        enum: ['active', 'suspended'],
        default: 'active'
    },
    headline: {
        type: String,
        trim: true,
        maxlength: 160,
        default: ''
    },
    skills: {
        type: [{ type: String, trim: true, maxlength: 60 }],
        default: [],
        validate: {
            validator: (skills) => skills.length <= 50,
            message: 'A candidate may list up to 50 skills'
        }
    },
    phone: {
        type: String,
        trim: true,
        maxlength: 30,
        default: ''
    },
    location: {
        type: String,
        trim: true,
        maxlength: 120,
        default: ''
    },
    workModePreference: {
        type: String,
        enum: ['any', 'remote', 'hybrid', 'on-site'],
        default: 'any'
    },
    savedJobs: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Job'
    }],
    checkedIn: {
        type: Boolean,
        default: false
    },
    otp: {
        type: String,
        default: null
    },
    otpExpiry: {
        type: Date,
        default: null
    },
    isVerified: {
        type: Boolean,
        default: false
    }
});

staffSchema.statics.ROLES = STAFF_ROLES;

module.exports = mongoose.model('Staff', staffSchema);