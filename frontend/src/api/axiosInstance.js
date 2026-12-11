import axios from 'axios';
import { getToken, removeToken } from '../utils/storage';
import { API_BASE_URL } from './apiConfig';

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  }
});

axiosInstance.interceptors.request.use((config) => {
  config.baseURL = API_BASE_URL;
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      removeToken();
    }

    const responseData = error.response?.data;
    if (typeof responseData === 'string' && responseData.trim()) {
      error.message = responseData;
    } else if (typeof responseData?.message === 'string' && responseData.message.trim()) {
      error.message = responseData.message;
    } else if (typeof responseData?.error === 'string' && responseData.error.trim()) {
      error.message = responseData.error;
    } else if (typeof responseData?.error?.message === 'string' && responseData.error.message.trim()) {
      error.message = responseData.error.message;
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;
