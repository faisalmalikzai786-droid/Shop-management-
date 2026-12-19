import apiClient from './client';

export const searchPosProducts = async (params = {}) => {
  const response = await apiClient.get('/pos/products', { params });
  return response.data;
};
