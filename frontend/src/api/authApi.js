import axiosInstance from './axiosInstance';

export async function registerStaff(userData) {
  const response = await axiosInstance.post('/auth/register', userData);
  return response.data;
}

export async function loginStaff(credentials) {
  const response = await axiosInstance.post('/auth/login', credentials);
  return response.data;
}

export async function getCurrentUser() {
  const response = await axiosInstance.get('/auth/me');
  return response.data;
}

export async function upgradeToEmployer() {
  const response = await axiosInstance.post('/auth/employer-upgrade');
  return response.data;
}

export async function getAuthSession() {
  const response = await axiosInstance.get('/auth/session');
  return response.data;
}

export async function logoutStaff() {
  const response = await axiosInstance.post('/auth/logout');
  return response.data;
}

export async function verifyOtp({ email, otp }) {
  const response = await axiosInstance.post('/auth/verify-otp', { email, otp });
  return response.data;
}

export async function requestPasswordReset({ email }) {
  const response = await axiosInstance.post('/auth/forgot-password', { email });
  return response.data;
}

export async function resetPassword({ email, otp, newPassword }) {
  const response = await axiosInstance.post('/auth/reset-password', { email, otp, newPassword });
  return response.data;
}
