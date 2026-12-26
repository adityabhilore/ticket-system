import axios from 'axios';

// Production: https://ticket-system-api-5pr4.onrender.com/api
// Local: http://localhost:5000/api
// Reads REACT_APP_API_URL from .env; falls back to local backend.
export const API_URL = import.meta.env.REACT_APP_API_URL || 'http://localhost:5000/api';

// Create axios instance
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
  },
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    console.warn('⚠️  No token found in localStorage');
  }
  return config;
});

// Handle response errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error('API Error:', {
      status: error.response?.status,
      message: error.response?.data?.message,
      url: error.config?.url,
      headers: error.config?.headers,
    });

    // A wrong password is also a 401, and its message must stay on the login page
    if (error.response?.status === 401 && error.config?.url !== '/auth/login') {
      console.warn('🔓 Unauthorized (401) - Logging out');
      // Clear token and redirect to login
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
