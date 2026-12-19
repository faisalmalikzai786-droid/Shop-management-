import apiClient from './client';

export const fetchExpenseCategories = async () => {
  const response = await apiClient.get('/expenses/categories');
  return response.data;
};

export const fetchExpenseSummary = async (params = {}) => {
  const response = await apiClient.get('/expenses/summary', { params });
  return response.data;
};

export const fetchExpenses = async (params = {}) => {
  const response = await apiClient.get('/expenses', { params });
  return response.data;
};

export const fetchExpenseById = async (id) => {
  const response = await apiClient.get(`/expenses/${id}`);
  return response.data;
};

export const createExpense = async (payload) => {
  const response = await apiClient.post('/expenses', payload);
  return response.data;
};

export const updateExpense = async (id, payload) => {
  const response = await apiClient.put(`/expenses/${id}`, payload);
  return response.data;
};

export const deleteExpense = async (id) => {
  const response = await apiClient.delete(`/expenses/${id}`);
  return response.data;
};
