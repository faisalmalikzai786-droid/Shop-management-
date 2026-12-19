import apiClient from './client';

export const fetchCustomers = async (params = {}) => {
  const response = await apiClient.get('/customers', { params });
  return response.data;
};

export const fetchCreditSummary = async () => {
  const response = await apiClient.get('/customers/credit-summary');
  return response.data;
};

export const fetchCreditLedger = async (params = {}) => {
  const response = await apiClient.get('/customers/credit-ledger', { params });
  return response.data;
};

export const fetchCustomerById = async (id) => {
  const response = await apiClient.get(`/customers/${id}`);
  return response.data;
};

export const createCustomer = async (payload) => {
  const response = await apiClient.post('/customers', payload);
  return response.data;
};

export const updateCustomer = async (id, payload) => {
  const response = await apiClient.put(`/customers/${id}`, payload);
  return response.data;
};

export const updateCustomerStatus = async (id, isActive) => {
  const response = await apiClient.patch(`/customers/${id}/status`, { isActive });
  return response.data;
};

export const recordCustomerPayment = async (id, payload) => {
  const response = await apiClient.post(`/customers/${id}/payments`, payload);
  return response.data;
};
