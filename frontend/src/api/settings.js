import apiClient from './client';

export const fetchResetStatus = async () => {
  const response = await apiClient.get('/settings/reset-status');
  return response.data;
};

export const resetAllData = async ({ password, confirmationPhrase }) => {
  const response = await apiClient.post('/settings/reset-all-data', {
    password,
    confirmationPhrase,
  });
  return response.data;
};
