import axiosInstance from './axiosInstance';

export async function applyToJob(jobId, { resume, coverLetter }) {
  const formData = new FormData();
  formData.append('resume', resume);
  formData.append('coverLetter', coverLetter);
  const response = await axiosInstance.post(
    `/jobs/${encodeURIComponent(jobId)}/apply`,
    formData,
    { headers: { 'Content-Type': null } }
  );
  return response.data;
}

export async function getMyApplications() {
  const response = await axiosInstance.get('/applications/me');
  return response.data;
}

export async function withdrawApplication(applicationId) {
  const response = await axiosInstance.patch(
    `/applications/${encodeURIComponent(applicationId)}/withdraw`
  );
  return response.data;
}

export async function downloadApplicationResume(applicationId) {
  const response = await axiosInstance.get(
    `/applications/${encodeURIComponent(applicationId)}/resume`,
    { responseType: 'blob' }
  );
  const downloadUrl = window.URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = response.headers['content-type']?.includes('wordprocessingml')
    ? 'resume.docx'
    : 'resume.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(downloadUrl);
}

export async function previewApplicationResume(applicationId) {
  const response = await axiosInstance.get(
    `/applications/${encodeURIComponent(applicationId)}/resume`,
    { params: { preview: 'true' }, responseType: 'blob' }
  );
  return response.data;
}

export async function getCandidateProfile() {
  const response = await axiosInstance.get('/candidates/me');
  return response.data;
}

export async function updateCandidateProfile(profile) {
  const response = await axiosInstance.patch('/candidates/me', profile);
  return response.data;
}

export async function getSavedJobs() {
  const response = await axiosInstance.get('/jobs/saved');
  return response.data;
}

export async function saveJob(jobId) {
  const response = await axiosInstance.post(`/jobs/${encodeURIComponent(jobId)}/save`);
  return response.data;
}

export async function unsaveJob(jobId) {
  const response = await axiosInstance.delete(`/jobs/${encodeURIComponent(jobId)}/save`);
  return response.data;
}
