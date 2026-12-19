import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { fetchMe, login as apiLogin, logout as apiLogout } from '../api/auth';
import { clearStoredAuth, getStoredToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  const refreshUser = useCallback(async () => {
    const result = await fetchMe();
    setUser(result.data);
    return result.data;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      // If we have no stored bearer token, still try cookie session via /me
      try {
        const result = await fetchMe();
        if (!cancelled) setUser(result.data);
      } catch {
        if (!cancelled) {
          clearStoredAuth();
          setUser(null);
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    };

    // Avoid noisy 401 on first paint when clearly logged out and no cookie expected
    if (!getStoredToken() && !document.cookie.includes('csrfToken=')) {
      setBootstrapping(false);
      return undefined;
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username, password) => {
    const result = await apiLogin({ username, password });
    setUser(result.data.user);
    return result.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      bootstrapping,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'admin',
      login,
      logout,
      refreshUser,
      hasRole: (...roles) => Boolean(user && roles.includes(user.role)),
    }),
    [user, bootstrapping, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
};
