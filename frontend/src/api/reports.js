import apiClient from './client';

export const fetchOverviewReport = async (params = {}) => {
  const response = await apiClient.get('/reports/overview', { params });
  return response.data;
};

export const fetchSalesReport = async (params = {}) => {
  const response = await apiClient.get('/reports/sales', { params });
  return response.data;
};

export const fetchPurchasesReport = async (params = {}) => {
  const response = await apiClient.get('/reports/purchases', { params });
  return response.data;
};

export const fetchExpensesReport = async (params = {}) => {
  const response = await apiClient.get('/reports/expenses', { params });
  return response.data;
};

export const fetchProfitLossReport = async (params = {}) => {
  const response = await apiClient.get('/reports/profit-loss', { params });
  return response.data;
};

export const fetchInventoryReport = async (params = {}) => {
  const response = await apiClient.get('/reports/inventory', { params });
  return response.data;
};

export const fetchSupplierPayablesReport = async (params = {}) => {
  const response = await apiClient.get('/reports/supplier-payables', { params });
  return response.data;
};

export const fetchCustomerDebtReport = async (params = {}) => {
  const response = await apiClient.get('/reports/customer-debt', { params });
  return response.data;
};
