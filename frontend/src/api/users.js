import apiClient from './client';

export const fetchUsers = async (params = {}) => {
  const response = await apiClient.get('/users', { params });
  return response.data;
};

export const fetchUserById = async (id) => {
  const response = await apiClient.get(`/users/${id}`);
  return response.data;
};

export const createUser = async (payload) => {
  const response = await apiClient.post('/users', payload);
  return response.data;
};

export const updateUser = async (id, payload) => {
  const response = await apiClient.put(`/users/${id}`, payload);
  return response.data;
};

export const updateUserStatus = async (id, isActive) => {
  const response = await apiClient.patch(`/users/${id}/status`, { isActive });
  return response.data;
};

export const deleteUser = async (id) => {
  const response = await apiClient.delete(`/users/${id}`);
  return response.data;
};
