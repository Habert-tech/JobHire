import axiosInstance from './axiosInstance';

export async function getMyOrganization() {
  const response = await axiosInstance.get('/employer/organization/me');
  return response.data;
}

export async function createOrganization(organization) {
  const response = await axiosInstance.post('/employer/organization', organization);
  return response.data;
}

export async function updateOrganization(organization) {
  const response = await axiosInstance.patch('/employer/organization/me', organization);
  return response.data;
}

export async function getEmployerJobs() {
  const response = await axiosInstance.get('/employer/jobs');
  return response.data;
}

export async function createEmployerJob(job) {
  const response = await axiosInstance.post('/employer/jobs', job);
  return response.data;
}

export async function updateEmployerJob(jobId, job) {
  const response = await axiosInstance.patch(
    `/employer/jobs/${encodeURIComponent(jobId)}`,
    job
  );
  return response.data;
}

export async function getJobApplications(jobId, status) {
  const response = await axiosInstance.get(
    `/employer/jobs/${encodeURIComponent(jobId)}/applications`,
    { params: status ? { status } : undefined }
  );
  return response.data;
}

export async function updateEmployerApplication(applicationId, updates) {
  const response = await axiosInstance.patch(
    `/employer/applications/${encodeURIComponent(applicationId)}`,
    updates
  );
  return response.data;
}

export async function updateApplicationStatus(applicationId, updates) {
  const response = await axiosInstance.patch(
    `/applications/${encodeURIComponent(applicationId)}/status`,
    updates
  );
  return response.data;
}
