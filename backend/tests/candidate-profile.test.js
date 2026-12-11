const assert = require('node:assert/strict');
const { test } = require('node:test');

const Staff = require('../models/Staff');
const candidateController = require('../controllers/candidateController');

const PROFILE_LINK_FIELDS = [
    'linkedinUrl',
    'portfolioUrl',
    'tiktokUrl',
    'instagramUrl',
    'youtubeUrl'
];

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

async function invokeController(handler, request) {
    const response = createResponse();
    let forwardedError;
    await handler(request, response, (error) => {
        forwardedError = error;
    });
    if (forwardedError) {
        throw forwardedError;
    }
    return response;
}

async function withStaffMethods(methods, run) {
    const originals = Object.entries(methods).map(([name, replacement]) => {
        const original = Staff[name];
        Staff[name] = replacement;
        return [name, original];
    });
    try {
        await run();
    } finally {
        for (const [name, original] of originals.reverse()) {
            Staff[name] = original;
        }
    }
}

test('candidate schema provides optional link and bio defaults with a bio length limit', () => {
    const candidate = new Staff({ email: 'candidate@example.test' });

    for (const field of PROFILE_LINK_FIELDS) {
        assert.equal(candidate[field], '');
        assert.equal(Staff.schema.path(field).instance, 'String');
    }
    assert.equal(candidate.furtherInfo, '');
    assert.equal(Staff.schema.path('furtherInfo').options.maxlength, 1000);
});

test('candidate profile reads and updates links and further information', async () => {
    const profile = {
        headline: 'Program coordinator',
        skills: ['planning'],
        phone: '',
        location: 'Nairobi',
        workModePreference: 'hybrid',
        linkedinUrl: 'https://linkedin.example/in/candidate',
        portfolioUrl: 'https://github.com/candidate',
        tiktokUrl: '',
        instagramUrl: '',
        youtubeUrl: '',
        furtherInfo: 'Available to relocate.'
    };
    let persistedUpdates;

    await withStaffMethods({
        findById: () => ({
            select: async (fields) => {
                for (const field of [...PROFILE_LINK_FIELDS, 'furtherInfo']) {
                    assert.match(fields, new RegExp(`\\b${field}\\b`));
                }
                return profile;
            }
        }),
        findByIdAndUpdate: (id, update, options) => {
            assert.equal(id, 'candidate-id');
            assert.equal(options.runValidators, true);
            persistedUpdates = update.$set;
            return {
                select: async () => ({ ...profile, ...persistedUpdates })
            };
        }
    }, async () => {
        const read = await invokeController(candidateController.getProfile, {
            user: { id: 'candidate-id' }
        });
        assert.equal(read.statusCode, 200);
        assert.equal(read.body.portfolioUrl, profile.portfolioUrl);
        assert.equal(read.body.furtherInfo, profile.furtherInfo);

        const updated = await invokeController(candidateController.updateProfile, {
            user: { id: 'candidate-id' },
            body: {
                linkedinUrl: '  linkedin.example/in/new-candidate  ',
                portfolioUrl: 'github.com/new-candidate',
                tiktokUrl: '',
                instagramUrl: 'https://instagram.example/new-candidate',
                youtubeUrl: '',
                furtherInfo: '  Open to relocation.  '
            }
        });

        assert.equal(updated.statusCode, 200);
        assert.equal(persistedUpdates.linkedinUrl, 'https://linkedin.example/in/new-candidate');
        assert.equal(persistedUpdates.portfolioUrl, 'https://github.com/new-candidate');
        assert.equal(persistedUpdates.tiktokUrl, '');
        assert.equal(persistedUpdates.furtherInfo, 'Open to relocation.');
        assert.equal(updated.body.instagramUrl, 'https://instagram.example/new-candidate');
    });
});

test('candidate profile rejects non-HTTP URL schemes and bio text over 1000 characters', async () => {
    let updateCalls = 0;
    await withStaffMethods({
        findByIdAndUpdate: () => {
            updateCalls += 1;
            throw new Error('Invalid profile data must not be persisted');
        }
    }, async () => {
        for (const url of ['javascript:alert(1)', 'ftp://example.test/profile', 'http:/example.test']) {
            const response = await invokeController(candidateController.updateProfile, {
                user: { id: 'candidate-id' },
                body: { linkedinUrl: url }
            });
            assert.equal(response.statusCode, 400);
        }

        const bioResponse = await invokeController(candidateController.updateProfile, {
            user: { id: 'candidate-id' },
            body: { furtherInfo: 'x'.repeat(1001) }
        });
        assert.equal(bioResponse.statusCode, 400);
        assert.equal(updateCalls, 0);
    });
});
