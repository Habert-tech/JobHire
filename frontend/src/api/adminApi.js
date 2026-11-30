import axiosInstance from './axiosInstance';

async function get(path) {
  const response = await axiosInstance.get(`/admin/${path}`);
  return response.data;
}

async function patch(path, payload) {
  const response = await axiosInstance.patch(`/admin/${path}`, payload);
  return response.data;
}

export function getAdminStats() {
  return get('stats');
}

export function getAdminOrganizations() {
  return get('organizations');
}

export function verifyAdminOrganization(id, status, reason = '') {
  return patch(`organizations/${encodeURIComponent(id)}/verify`, { status, reason });
}

export async function getAdminJobs(status = 'pending') {
  const response = await axiosInstance.get('/admin/jobs', { params: { status } });
  return response.data;
}

export function moderateAdminJob(id, action, reason = '') {
  return patch(`jobs/${encodeURIComponent(id)}/moderate`, { action, reason });
}

export function getAdminUsers() {
  return get('users');
}

export function updateAdminUserStatus(id, accountStatus, reason = '') {
  return patch(`users/${encodeURIComponent(id)}/status`, { accountStatus, reason });
}

export function getAdminReports() {
  return get('reports');
}

export function resolveAdminReport(id, status, reason = '') {
  return patch(`reports/${encodeURIComponent(id)}`, { status, reason });
}

export function getAdminAuditLogs() {
  return get('audit-logs');
}
