const REQUIRED_PRODUCTION_VALUES = ['MONGO_URI', 'JWT_SECRET', 'SESSION_SECRET'];

function isPlaceholder(value) {
    return /[<>]/.test(value)
        || /^(your|change|replace|example|sample|placeholder|default|password|secret|insecure)[_-]/i.test(value);
}

function isLocalMongoUri(value) {
    const authority = value.replace(/^mongodb(?:\+srv)?:\/\//i, '').split('/')[0];
    const host = authority.split('@').pop();
    return /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i.test(host);
}

function validateProductionEnv(env = process.env) {
    if (env.NODE_ENV !== 'production') {
        return;
    }

    const problems = [];
    for (const name of REQUIRED_PRODUCTION_VALUES) {
        if (!env[name] || !env[name].trim()) {
            problems.push(`${name} is required`);
        }
    }

    if (env.MONGO_URI && !/^mongodb(?:\+srv)?:\/\//i.test(env.MONGO_URI)) {
        problems.push('MONGO_URI must use mongodb:// or mongodb+srv://');
    } else if (env.MONGO_URI && isPlaceholder(env.MONGO_URI)) {
        problems.push('MONGO_URI must not contain template placeholder values');
    } else if (env.MONGO_URI && isLocalMongoUri(env.MONGO_URI)) {
        problems.push('MONGO_URI must not point to localhost in production');
    }

    for (const name of ['JWT_SECRET', 'SESSION_SECRET']) {
        const value = env[name] || '';
        if (value && value.length < 32) {
            problems.push(`${name} must be at least 32 characters`);
        } else if (value && isPlaceholder(value)) {
            problems.push(`${name} must not use a template or insecure default value`);
        }
    }

    if (env.JWT_SECRET && env.JWT_SECRET === env.SESSION_SECRET) {
        problems.push('JWT_SECRET and SESSION_SECRET must be different values');
    }

    if (problems.length) {
        throw new Error(`[Startup] Invalid production environment: ${problems.join('; ')}`);
    }
}

module.exports = { validateProductionEnv, isPlaceholder, isLocalMongoUri };
