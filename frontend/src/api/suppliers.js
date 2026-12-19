import apiClient from './client';

export const fetchSuppliers = async (params = {}) => {
  const response = await apiClient.get('/suppliers', { params });
  return response.data;
};

export const fetchSupplierById = async (id) => {
  const response = await apiClient.get(`/suppliers/${id}`);
  return response.data;
};

export const createSupplier = async (payload) => {
  const response = await apiClient.post('/suppliers', payload);
  return response.data;
};

export const updateSupplier = async (id, payload) => {
  const response = await apiClient.put(`/suppliers/${id}`, payload);
  return response.data;
};

export const updateSupplierStatus = async (id, isActive) => {
  const response = await apiClient.patch(`/suppliers/${id}/status`, { isActive });
  return response.data;
};
