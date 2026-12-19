import apiClient from './client';

export const createSale = async (payload) => {
  const response = await apiClient.post('/sales', payload, {
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
  });
  return response.data;
};

export const fetchSales = async (params = {}) => {
  const response = await apiClient.get('/sales', { params });
  return response.data;
};

export const fetchSaleById = async (id) => {
  const response = await apiClient.get(`/sales/${id}`);
  return response.data;
};

export const fetchSaleReceipt = async (id) => {
  const response = await apiClient.get(`/sales/${id}/receipt`);
  return response.data;
};

export const addSalePayment = async (id, payload) => {
  const response = await apiClient.post(`/sales/${id}/payments`, payload, {
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
  });
  return response.data;
};
