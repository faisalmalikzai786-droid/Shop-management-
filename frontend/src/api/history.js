import apiClient from './client';

export const fetchHistorySummary = async () => {
  const response = await apiClient.get('/history/summary');
  return response.data;
};

export const fetchHistoryMeta = async () => {
  const response = await apiClient.get('/history/meta');
  return response.data;
};

export const fetchAuditLogs = async (params = {}) => {
  const response = await apiClient.get('/history/audit', { params });
  return response.data;
};

export const fetchAuditLogById = async (id) => {
  const response = await apiClient.get(`/history/audit/${id}`);
  return response.data;
};

export const fetchTransactionHistory = async (params = {}) => {
  const response = await apiClient.get('/history/transactions', { params });
  return response.data;
};

export const exportAuditLogsCsv = async (params = {}) => {
  const response = await apiClient.get('/history/export', {
    params,
    responseType: 'blob',
  });
  return response;
};
