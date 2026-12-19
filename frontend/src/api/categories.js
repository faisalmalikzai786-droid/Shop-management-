import apiClient from './client';

export const fetchCategories = async (params = {}) => {
  const response = await apiClient.get('/categories', { params });
  return response.data;
};

export const fetchCategoryById = async (id) => {
  const response = await apiClient.get(`/categories/${id}`);
  return response.data;
};

export const createCategory = async (payload) => {
  const response = await apiClient.post('/categories', payload);
  return response.data;
};

export const updateCategory = async (id, payload) => {
  const response = await apiClient.put(`/categories/${id}`, payload);
  return response.data;
};

export const updateCategoryStatus = async (id, isActive) => {
  const response = await apiClient.patch(`/categories/${id}/status`, {
    isActive,
  });
  return response.data;
};
