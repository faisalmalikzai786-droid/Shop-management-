import axios from 'axios';

/**
 * Shared Axios instance for API calls.
 *
 * Auth strategy (Phase 3):
 * - Prefer HttpOnly cookie when the frontend and API share an origin
 *   (Vite proxy in development: VITE_API_URL=/api).
 * - Also send Authorization Bearer when a token is available (API scripts,
 *   or direct cross-origin calls to localhost:5000).
 * - CSRF: for cookie-based mutating requests, send X-CSRF-Token from the
 *   readable csrfToken cookie (double-submit).
 */
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
  withCredentials: true,
});

const TOKEN_KEY = 'sms_access_token';
const CSRF_KEY = 'sms_csrf_token';

export const getStoredToken = () => {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setStoredAuth = ({ accessToken, csrfToken } = {}) => {
  try {
    if (accessToken) sessionStorage.setItem(TOKEN_KEY, accessToken);
    if (csrfToken) sessionStorage.setItem(CSRF_KEY, csrfToken);
  } catch {
    // sessionStorage may be unavailable in some browsers / private modes
  }
};

export const clearStoredAuth = () => {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(CSRF_KEY);
  } catch {
    // ignore
  }
};

const getCookie = (name) => {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const method = (config.method || 'get').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf =
      getCookie('csrfToken') ||
      (() => {
        try {
          return sessionStorage.getItem(CSRF_KEY);
        } catch {
          return null;
        }
      })();
    if (csrf) {
      config.headers['X-CSRF-Token'] = csrf;
    }
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const isAuthEndpoint =
      url.includes('/auth/login') || url.includes('/auth/logout');

    // Password re-check on Reset All Data returns an auth-style failure but
    // must NOT wipe the session — the admin is still logged in.
    const isPasswordRecheck =
      url.includes('/settings/reset-all-data') ||
      url.includes('reset-all-data');

    if (status === 401 && !isAuthEndpoint && !isPasswordRecheck) {
      clearStoredAuth();
      if (
        typeof window !== 'undefined' &&
        !window.location.pathname.startsWith('/login')
      ) {
        const returnTo = encodeURIComponent(
          window.location.pathname + window.location.search
        );
        window.location.assign(`/login?expired=1&from=${returnTo}`);
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
