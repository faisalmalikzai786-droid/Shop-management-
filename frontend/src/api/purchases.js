import apiClient from './client';

export const fetchPurchases = async (params = {}) => {
  const response = await apiClient.get('/purchases', { params });
  return response.data;
};

export const fetchPurchaseById = async (id) => {
  const response = await apiClient.get(`/purchases/${id}`);
  return response.data;
};

export const createPurchase = async (payload) => {
  const response = await apiClient.post('/purchases', payload);
  return response.data;
};

export const updatePurchase = async (id, payload) => {
  const response = await apiClient.put(`/purchases/${id}`, payload);
  return response.data;
};

export const receivePurchase = async (id) => {
  const response = await apiClient.post(`/purchases/${id}/receive`);
  return response.data;
};

export const cancelPurchase = async (id) => {
  const response = await apiClient.post(`/purchases/${id}/cancel`);
  return response.data;
};

export const addPurchasePayment = async (id, payload) => {
  const response = await apiClient.post(`/purchases/${id}/payments`, payload);
  return response.data;
};
