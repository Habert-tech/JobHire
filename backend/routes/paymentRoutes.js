const express = require('express');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const Job = require('../models/Job');
const Staff = require('../models/Staff');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const mpesa = require('../utils/mpesa');

const router = express.Router();

const employerAccess = authorizeRoles(Staff.ROLES.EMPLOYER);
const UPGRADE_PRICES = Object.freeze({
    featured_job: 500,
    verified_employer: 1000
});

router.post('/employer-upgrade', protect, employerAccess, async (req, res, next) => {
    const { phoneNumber, upgradeType, jobId } = req.body || {};
    if (!Object.hasOwn(UPGRADE_PRICES, upgradeType)) {
        return res.status(400).json({ message: 'Choose a valid employer upgrade.' });
    }

    const normalizedPhone = mpesa.normalizePhoneNumber(phoneNumber);
    if (!normalizedPhone) {
        return res.status(400).json({ message: 'Enter a valid Kenyan mobile number.' });
    }

    const employerId = req.user?._id || req.user?.id;
    let targetJob = null;
    if (upgradeType === 'featured_job') {
        if (!mongoose.isValidObjectId(jobId)) {
            return res.status(400).json({ message: 'Choose one of your job listings to feature.' });
        }
        try {
            targetJob = await Job.findOne({ _id: jobId, postedBy: employerId })
                .select('_id isFeatured');
        } catch (error) {
            return next(error);
        }
        if (!targetJob) {
            return res.status(404).json({ message: 'Job listing not found.' });
        }
        if (targetJob.isFeatured) {
            return res.status(409).json({ message: 'This job listing is already featured.' });
        }
    } else if (jobId) {
        return res.status(400).json({ message: 'A job listing is not required for employer verification.' });
    }

    const amount = UPGRADE_PRICES[upgradeType];
    try {
        const darajaResponse = await mpesa.initiateStkPush({
            phoneNumber: normalizedPhone,
            amount,
            description: upgradeType === 'featured_job'
                ? 'Featured job upgrade'
                : 'Verified employer upgrade'
        });
        const payment = await Payment.create({
            employerId,
            jobId: targetJob?._id || null,
            upgradeType,
            phoneNumber: normalizedPhone,
            amount,
            merchantRequestID: darajaResponse.MerchantRequestID,
            checkoutRequestID: darajaResponse.CheckoutRequestID,
            status: 'pending'
        });
        return res.status(200).json({
            checkoutRequestID: payment.checkoutRequestID,
            amount: payment.amount,
            status: payment.status,
            message: 'STK Push sent. Check your phone and enter your M-Pesa PIN.'
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/callback', async (req, res) => {
    const callback = req.body?.Body?.stkCallback;
    const checkoutRequestID = callback?.CheckoutRequestID;
    if (typeof checkoutRequestID === 'string' && checkoutRequestID) {
        try {
            const resultCode = Number(callback.ResultCode);
            if (resultCode === 0) {
                const items = callback.CallbackMetadata?.Item;
                const receipt = Array.isArray(items)
                    ? items.find((item) => item.Name === 'MpesaReceiptNumber')?.Value
                    : null;
                const payment = await Payment.findOneAndUpdate(
                    { checkoutRequestID, status: 'pending' },
                    {
                        $set: {
                            status: 'completed',
                            mpesaReceiptNumber: receipt ? String(receipt) : '',
                            resultDesc: callback.ResultDesc || 'Payment completed'
                        }
                    },
                    { returnDocument: 'after' }
                );

                if (payment?.upgradeType === 'featured_job' && payment.jobId) {
                    await Job.updateOne(
                        { _id: payment.jobId, postedBy: payment.employerId },
                        { $set: { isFeatured: true } }
                    );
                } else if (payment?.upgradeType === 'verified_employer') {
                    await Staff.updateOne(
                        { _id: payment.employerId, role: Staff.ROLES.EMPLOYER },
                        { $set: { isVerifiedEmployer: true } }
                    );
                }
            } else {
                await Payment.updateOne(
                    { checkoutRequestID, status: 'pending' },
                    {
                        $set: {
                            status: 'failed',
                            resultDesc: callback.ResultDesc || 'Payment failed'
                        }
                    }
                );
            }
        } catch (error) {
            console.error('Unable to process M-Pesa payment callback:', error);
        }
    }
    return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

router.get('/status/:checkoutRequestID', protect, employerAccess, async (req, res, next) => {
    try {
        const payment = await Payment.findOne({
            checkoutRequestID: req.params.checkoutRequestID,
            employerId: req.user?._id || req.user?.id
        }).select('status mpesaReceiptNumber resultDesc amount upgradeType jobId');

        if (!payment) {
            return res.status(404).json({ message: 'Payment not found.' });
        }
        return res.status(200).json({
            status: payment.status,
            mpesaReceiptNumber: payment.mpesaReceiptNumber,
            resultDesc: payment.resultDesc,
            amount: payment.amount,
            upgradeType: payment.upgradeType,
            jobId: payment.jobId
        });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
