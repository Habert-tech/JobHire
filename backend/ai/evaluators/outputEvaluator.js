const { RESPONSE_SCHEMAS } = require('../prompts/schemas');

const UNSUPPORTED_CLAIM_PATTERN = /\b\d+(?:\.\d+)?\s*%|\b(?:probability|guaranteed|certain to be hired|will get hired|will be hired)\b/i;

function validateJsonSchema(value, schema, path = '$') {
    const errors = [];
    if (schema.type === 'object') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return [`${path} must be an object`];
        }
        for (const key of schema.required || []) {
            if (!Object.hasOwn(value, key)) errors.push(`${path}.${key} is required`);
        }
        if (schema.additionalProperties === false) {
            for (const key of Object.keys(value)) {
                if (!Object.hasOwn(schema.properties || {}, key)) errors.push(`${path}.${key} is not allowed`);
            }
        }
        for (const [key, propertySchema] of Object.entries(schema.properties || {})) {
            if (Object.hasOwn(value, key)) {
                errors.push(...validateJsonSchema(value[key], propertySchema, `${path}.${key}`));
            }
        }
        return errors;
    }

    if (schema.type === 'array') {
        if (!Array.isArray(value)) return [`${path} must be an array`];
        if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path} has too few items`);
        if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path} has too many items`);
        if (schema.items) {
            value.forEach((item, index) => {
                errors.push(...validateJsonSchema(item, schema.items, `${path}[${index}]`));
            });
        }
        return errors;
    }

    const typeMatches = schema.type === 'integer'
        ? Number.isInteger(value)
        : schema.type === 'number'
            ? Number.isFinite(value)
            : schema.type === 'null'
                ? value === null
                : typeof value === schema.type;
    if (!typeMatches) return [`${path} must be ${schema.type}`];
    if (schema.enum && !schema.enum.includes(value)) errors.push(`${path} has an unsupported value`);
    if (schema.type === 'string') {
        if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path} is too short`);
        if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path} is too long`);
    }
    if (['integer', 'number'].includes(schema.type)) {
        if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path} is below its minimum`);
        if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path} is above its maximum`);
    }
    return errors;
}

function collectStrings(value) {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(collectStrings);
    if (value && typeof value === 'object') return Object.values(value).flatMap(collectStrings);
    return [];
}

function evaluateStructuredOutput(schemaName, output, context = {}) {
    const schema = RESPONSE_SCHEMAS[schemaName];
    if (!schema) {
        return { valid: false, errors: ['Unknown structured output schema'] };
    }
    const errors = validateJsonSchema(output, schema);
    if (['jobSearch', 'resumeAnalysis'].includes(schemaName)
        && collectStrings(output).some((text) => UNSUPPORTED_CLAIM_PATTERN.test(text))) {
        errors.push('Output contains an unsupported hiring-probability claim');
    }
    if (schemaName === 'resumeAnalysis' && output?.candidateReviewRequired !== true) {
        errors.push('Resume analysis must require candidate review');
    }
    if (schemaName === 'jobSearch' && Array.isArray(output?.sourceIds)) {
        const allowed = new Set(context.allowedSourceIds || []);
        if (output.sourceIds.some((sourceId) => !allowed.has(sourceId))) {
            errors.push('Output cited a source that was not retrieved');
        }
        if (context.allowedSourceIds?.length && output.answer?.trim() && output.sourceIds.length === 0) {
            errors.push('A grounded answer must cite at least one retrieved source');
        }
    }
    return { valid: errors.length === 0, errors };
}

function evaluateToolPermission(role, toolName, definitions) {
    const definition = definitions?.[toolName];
    const normalizedRole = role === 'student' ? 'jobseeker' : role;
    return Boolean(definition && definition.roles.includes(normalizedRole));
}

module.exports = {
    validateJsonSchema,
    evaluateStructuredOutput,
    evaluateToolPermission
};
