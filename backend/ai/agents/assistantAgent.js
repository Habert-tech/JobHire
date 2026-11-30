const { executeTool, getToolDefinitionsForRole } = require('../tools/registry');
const { AIServiceError } = require('../services/providerClient');

function availableTools(role) {
    return getToolDefinitionsForRole(role);
}

async function runRequestedTool({ role, userId, toolName, input }) {
    if (!userId) {
        throw new AIServiceError('Authentication is required for AI tools.', 401, 'AI_AUTH_REQUIRED');
    }
    return executeTool(toolName, input, { role, userId });
}

module.exports = { availableTools, runRequestedTool };
