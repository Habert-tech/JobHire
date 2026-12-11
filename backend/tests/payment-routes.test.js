const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const Job = require('../models/Job');
const Payment = require('../models/Payment');
const Staff = require('../models/Staff');
const paymentRoutes = require('../routes/paymentRoutes');
const mpesa = require('../utils/mpesa');
const { errorHandler } = require('../middleware/errorMiddleware');

const employerId = '507f1f77bcf86cd799439011';
const jobId = '507f1f77bcf86cd799439012';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'payment-route-test-secret';

const app = express();
app.use(express.json());
app.use('/api/payments', paymentRoutes);
app.use(errorHandler);

function modelQuery(value) {
    return {
        select: async () => value,
        then(resolve, reject) {
            return Promise.resolve(value).then(resolve, reject);
        }
    };
}

async function withServer(run) {
    const server = await new Promise((resolve) => {
        const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    const { port } = server.address();
    try {
        await run(`http://127.0.0.1:${port}`);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

async function withStubs(stubs, run) {
    const originals = [];
    for (const [object, name, replacement] of stubs) {
        originals.push([object, name, object[name]]);
        object[name] = replacement;
    }
    try {
        await run();
    } finally {
        for (const [object, name, original] of originals.reverse()) {
            object[name] = original;
        }
    }
}

function authHeader(role) {
    const token = jwt.sign({ id: employerId }, process.env.JWT_SECRET);
    return {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Test-Role': role
    };
}

test('payment routes reject candidates and apply fixed employer pricing', async () => {
    let activeRole = 'jobseeker';
    let createdPayment;
    let initiatedAmount;
    await withStubs([
        [Staff, 'findById', (id) => modelQuery({ _id: id, role: activeRole })],
        [Payment, 'create', async (payment) => {
            createdPayment = payment;
            return { ...payment, checkoutRequestID: payment.checkoutRequestID };
        }],
        [mpesa, 'initiateStkPush', async ({ amount }) => {
            initiatedAmount = amount;
            return {
                MerchantRequestID: 'merchant-request',
                CheckoutRequestID: 'checkout-request'
            };
        }]
    ], async () => {
        await withServer(async (baseUrl) => {
            const candidateResponse = await fetch(`${baseUrl}/api/payments/employer-upgrade`, {
                method: 'POST',
                headers: authHeader('jobseeker'),
                body: JSON.stringify({
                    phoneNumber: '0712345678',
                    upgradeType: 'verified_employer'
                })
            });
            assert.equal(candidateResponse.status, 403);

            activeRole = 'employer';
            const response = await fetch(`${baseUrl}/api/payments/employer-upgrade`, {
                method: 'POST',
                headers: authHeader('employer'),
                body: JSON.stringify({
                    phoneNumber: '0712345678',
                    upgradeType: 'verified_employer',
                    amount: 1
                })
            });
            const body = await response.json();
            assert.equal(response.status, 200);
            assert.equal(initiatedAmount, 1000);
            assert.equal(createdPayment.amount, 1000);
            assert.equal(createdPayment.phoneNumber, '254712345678');
            assert.equal(createdPayment.status, 'pending');
            assert.equal(body.checkoutRequestID, 'checkout-request');
        });
    });
});

test('feature payments are limited to jobs owned by the authenticated employer', async () => {
    let capturedFilter;
    let initiated = false;
    await withStubs([
        [Staff, 'findById', (id) => modelQuery({ _id: id, role: 'employer' })],
        [Job, 'findOne', (filter) => {
            capturedFilter = filter;
            return modelQuery(null);
        }],
        [mpesa, 'initiateStkPush', async () => {
            initiated = true;
            throw new Error('Unowned job must not start a payment');
        }]
    ], async () => {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/payments/employer-upgrade`, {
                method: 'POST',
                headers: authHeader('employer'),
                body: JSON.stringify({
                    phoneNumber: '0712345678',
                    upgradeType: 'featured_job',
                    jobId
                })
            });
            assert.equal(response.status, 404);
            assert.deepEqual(capturedFilter, { _id: jobId, postedBy: employerId });
            assert.equal(initiated, false);
        });
    });
});

test('public callback applies successful upgrades and always acknowledges Safaricom', async () => {
    let capturedPaymentFilter;
    let capturedPaymentUpdate;
    let capturedJobFilter;
    await withStubs([
        [Payment, 'findOneAndUpdate', async (filter, update) => {
            capturedPaymentFilter = filter;
            capturedPaymentUpdate = update;
            return {
                employerId,
                jobId,
                upgradeType: 'featured_job'
            };
        }],
        [Job, 'updateOne', async (filter) => {
            capturedJobFilter = filter;
            return { matchedCount: 1 };
        }]
    ], async () => {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/payments/callback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    Body: {
                        stkCallback: {
                            CheckoutRequestID: 'checkout-request',
                            ResultCode: 0,
                            ResultDesc: 'Success',
                            CallbackMetadata: {
                                Item: [{ Name: 'MpesaReceiptNumber', Value: 'RCP123' }]
                            }
                        }
                    }
                })
            });
            assert.equal(response.status, 200);
            assert.deepEqual(await response.json(), { ResultCode: 0, ResultDesc: 'Accepted' });
            assert.deepEqual(capturedPaymentFilter, {
                checkoutRequestID: 'checkout-request',
                status: 'pending'
            });
            assert.equal(capturedPaymentUpdate.$set.status, 'completed');
            assert.equal(capturedPaymentUpdate.$set.mpesaReceiptNumber, 'RCP123');
            assert.deepEqual(capturedJobFilter, { _id: jobId, postedBy: employerId });
        });
    });
});

test('payment status lookup is restricted to the signed-in employer', async () => {
    let capturedFilter;
    await withStubs([
        [Staff, 'findById', (id) => modelQuery({ _id: id, role: 'employer' })],
        [Payment, 'findOne', (filter) => {
            capturedFilter = filter;
            return modelQuery({
                status: 'completed',
                mpesaReceiptNumber: 'RCP123',
                resultDesc: 'Success',
                amount: 1000,
                upgradeType: 'verified_employer',
                jobId: null
            });
        }]
    ], async () => {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/payments/status/checkout-request`, {
                headers: authHeader('employer')
            });
            assert.equal(response.status, 200);
            assert.deepEqual(capturedFilter, {
                checkoutRequestID: 'checkout-request',
                employerId
            });
            const body = await response.json();
            assert.equal(body.status, 'completed');
            assert.equal(body.mpesaReceiptNumber, 'RCP123');
        });
    });
});
