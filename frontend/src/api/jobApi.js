import axiosInstance from './axiosInstance';

export async function fetchJobs(params = {}) {
  const response = await axiosInstance.get('/jobs', { params });
  return response.data;
}

export async function fetchJobById(id) {
  const response = await axiosInstance.get(`/jobs/${encodeURIComponent(id)}`);
  return response.data;
}

export async function reportJob(id, report) {
  const response = await axiosInstance.post(
    `/jobs/${encodeURIComponent(id)}/report`,
    report
  );
  return response.data;
}

export async function createJob(jobData) {
  const response = await axiosInstance.post('/jobs', jobData);
  return response.data;
}

export async function updateJob(id, jobData) {
  const response = await axiosInstance.put(`/jobs/${encodeURIComponent(id)}`, jobData);
  return response.data;
}

export async function deleteJob(id) {
  const response = await axiosInstance.delete(`/jobs/${encodeURIComponent(id)}`);
  return response.data;
}
