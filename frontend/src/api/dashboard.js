import apiClient from './client';

export const fetchDashboardSummary = async () => {
  const response = await apiClient.get('/dashboard/summary');
  return response.data;
};

export const fetchSalesTrend = async (range = '7d') => {
  const response = await apiClient.get('/dashboard/sales-trend', {
    params: { range },
  });
  return response.data;
};

export const fetchTopProducts = async (range = '7d') => {
  const response = await apiClient.get('/dashboard/top-products', {
    params: { range },
  });
  return response.data;
};

export const fetchSalesByCategory = async (range = '7d') => {
  const response = await apiClient.get('/dashboard/sales-by-category', {
    params: { range },
  });
  return response.data;
};

export const fetchRecentActivity = async () => {
  const response = await apiClient.get('/dashboard/recent-activity');
  return response.data;
};
