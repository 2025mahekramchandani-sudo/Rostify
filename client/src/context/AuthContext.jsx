import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);
const SESSION_TIMEOUT_MS = 8000;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    // Always settle the bootstrap state, even if the API is slow or unreachable,
    // so the UI can never remain on the session-restore screen indefinitely.
    const safety = setTimeout(() => controller.abort(), SESSION_TIMEOUT_MS);

    api
      .get('/auth/session', undefined, controller.signal)
      .then((data) => {
        if (active) setUser(data?.authenticated ? data.user : null);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        clearTimeout(safety);
        if (active) setLoading(false);
      });

    const onUnauthorized = () => setUser(null);
    window.addEventListener('rostify:unauthorized', onUnauthorized);
    return () => {
      active = false;
      clearTimeout(safety);
      controller.abort();
      window.removeEventListener('rostify:unauthorized', onUnauthorized);
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* the local session is cleared regardless */
    }
    setUser(null);
  }, []);

  // Build the context value on every render (no memo with a dependency list)
  // so derived flags such as `loading` can never become stale.
  const value = {
    user,
    loading,
    login,
    logout,
    isManager: user?.role === 'manager',
    isEmployee: user?.role === 'employee',
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}