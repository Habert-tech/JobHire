const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
    employerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Staff',
        required: true,
        index: true
    },
    jobId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Job',
        default: null
    },
    upgradeType: {
        type: String,
        enum: ['featured_job', 'verified_employer'],
        required: true
    },
    phoneNumber: {
        type: String,
        required: true,
        match: /^254[17]\d{8}$/
    },
    amount: {
        type: Number,
        required: true,
        min: 1
    },
    merchantRequestID: {
        type: String,
        required: true
    },
    checkoutRequestID: {
        type: String,
        required: true,
        unique: true
    },
    mpesaReceiptNumber: {
        type: String,
        default: ''
    },
    status: {
        type: String,
        enum: ['pending', 'completed', 'failed'],
        default: 'pending'
    },
    resultDesc: {
        type: String,
        default: ''
    }
}, { timestamps: true });

module.exports = mongoose.model('Payment', paymentSchema);
