import apiClient from './client';

/**
 * Calls GET /api/health on the backend.
 */
export const fetchHealth = async () => {
  const response = await apiClient.get('/health');
  return response.data;
};
