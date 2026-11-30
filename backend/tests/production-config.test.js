const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProductionEnv } = require('../config/validateProductionEnv');

const VALID_PRODUCTION_ENV = {
    NODE_ENV: 'production',
    MONGO_URI: 'mongodb+srv://jobhire:password@cluster.example.mongodb.net/jobhire',
    JWT_SECRET: 'a'.repeat(48),
    SESSION_SECRET: 'b'.repeat(48)
};

test('production environment validation rejects missing and insecure critical values', () => {
    assert.throws(
        () => validateProductionEnv({ NODE_ENV: 'production' }),
        /MONGO_URI is required/
    );
    assert.throws(
        () => validateProductionEnv({
            ...VALID_PRODUCTION_ENV,
            JWT_SECRET: 'change_me_to_a_long_random_secret_value'
        }),
        /JWT_SECRET must not use a template/
    );
    assert.throws(
        () => validateProductionEnv({
            ...VALID_PRODUCTION_ENV,
            SESSION_SECRET: VALID_PRODUCTION_ENV.JWT_SECRET
        }),
        /must be different values/
    );
    assert.throws(
        () => validateProductionEnv({
            ...VALID_PRODUCTION_ENV,
            MONGO_URI: 'mongodb://localhost:27017/jobhire'
        }),
        /must not point to localhost/
    );
});

test('production environment validation accepts strong distinct secrets and development is not blocked', () => {
    assert.doesNotThrow(() => validateProductionEnv(VALID_PRODUCTION_ENV));
    assert.doesNotThrow(() => validateProductionEnv({ NODE_ENV: 'development' }));
});
