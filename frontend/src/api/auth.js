import apiClient, { setStoredAuth, clearStoredAuth } from './client';

export const login = async ({ username, password }) => {
  const response = await apiClient.post('/auth/login', { username, password });
  const data = response.data?.data;
  if (data?.accessToken) {
    setStoredAuth({
      accessToken: data.accessToken,
      csrfToken: data.csrfToken,
    });
  }
  return response.data;
};

export const logout = async () => {
  try {
    await apiClient.post('/auth/logout');
  } finally {
    clearStoredAuth();
  }
};

export const fetchMe = async () => {
  const response = await apiClient.get('/auth/me');
  return response.data;
};
