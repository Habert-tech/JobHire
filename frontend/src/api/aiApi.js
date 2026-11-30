import axiosInstance from './axiosInstance';

export async function askJobHireAssistant(question) {
  const response = await axiosInstance.post('/chat', { question });
  return response.data;
}

export async function callAiTool(toolName, argumentsValue = {}) {
  const response = await axiosInstance.post(
    `/ai/tools/${encodeURIComponent(toolName)}`,
    { arguments: argumentsValue }
  );
  return response.data.result;
}
