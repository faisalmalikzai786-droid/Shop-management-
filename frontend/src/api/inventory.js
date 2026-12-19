import apiClient from './client';

export const fetchInventory = async (params = {}) => {
  const response = await apiClient.get('/inventory', { params });
  return response.data;
};

export const fetchInventoryMovements = async (params = {}) => {
  const response = await apiClient.get('/inventory/movements', { params });
  return response.data;
};

export const createStockAdjustment = async (payload) => {
  const response = await apiClient.post('/inventory/adjustments', payload);
  return response.data;
};
