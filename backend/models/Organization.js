const mongoose = require('mongoose');

const ORGANIZATION_TYPES = Object.freeze([
    'private company',
    'NGO',
    'INGO',
    'government',
    'school/university',
    'recruitment agency',
    'SMB',
    'humanitarian',
    'international'
]);

const organizationSchema = new mongoose.Schema({
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        required: true,
        unique: true,
        index: true
    },
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 160
    },
    type: {
        type: String,
        required: true,
        enum: ORGANIZATION_TYPES
    },
    logo: {
        type: String,
        trim: true,
        maxlength: 2048,
        default: ''
    },
    description: {
        type: String,
        trim: true,
        maxlength: 4000,
        default: ''
    },
    website: {
        type: String,
        trim: true,
        maxlength: 2048,
        default: ''
    },
    officialEmail: {
        type: String,
        trim: true,
        lowercase: true,
        maxlength: 254,
        default: ''
    },
    country: {
        type: String,
        trim: true,
        maxlength: 100,
        default: ''
    },
    location: {
        type: String,
        trim: true,
        maxlength: 200,
        default: ''
    },
    industry: {
        type: String,
        trim: true,
        maxlength: 160,
        default: ''
    },
    verificationStatus: {
        type: String,
        enum: ['pending', 'verified', 'rejected', 'suspended'],
        default: 'pending'
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('Organization', organizationSchema);
module.exports.TYPES = ORGANIZATION_TYPES;
