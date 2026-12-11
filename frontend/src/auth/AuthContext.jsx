import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import {
  getAuthSession,
  getCurrentUser,
  loginStaff,
  logoutStaff,
  registerStaff,
  upgradeToEmployer as upgradeToEmployerRequest,
  verifyOtp as verifyOtpRequest
} from '../api/authApi';
import { getToken, removeToken, setToken as storeToken } from '../utils/storage';

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext(null);

function extractToken(payload) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const token = payload.token || payload.accessToken;
  if (typeof token === 'string' && token.trim()) {
    return token;
  }

  return extractToken(payload.data);
}

function extractUser(payload) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  if (payload.user && typeof payload.user === 'object') {
    return payload.user;
  }
  if (payload.staff && typeof payload.staff === 'object') {
    return payload.staff;
  }
  if (payload.data && typeof payload.data === 'object') {
    return extractUser(payload.data) || payload.data;
  }
  if (payload.id || payload._id || payload.email) {
    return payload;
  }

  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const clearAuth = useCallback(() => {
    removeToken();
    setUser(null);
    setToken(null);
    setIsAuthenticated(false);
  }, []);

  const acceptToken = useCallback((nextToken) => {
    if (!storeToken(nextToken)) {
      throw new Error('Unable to persist authentication token');
    }

    setToken(nextToken);
    setIsAuthenticated(true);
  }, []);

  const saveAuth = useCallback(async (payload) => {
    const nextToken = extractToken(payload);
    if (!nextToken) {
      throw new Error('Authentication response did not include a token');
    }
    if (!storeToken(nextToken)) {
      throw new Error('Unable to persist authentication token');
    }

    setToken(nextToken);

    try {
      const nextUser = extractUser(payload) || extractUser(await getCurrentUser());
      if (!nextUser) {
        throw new Error('Authentication response did not include a user');
      }

      setUser(nextUser);
      setIsAuthenticated(true);
    } catch (error) {
      clearAuth();
      throw error;
    }
  }, [clearAuth]);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      const storedToken = getToken();

      if (!storedToken) {
        try {
          const session = await getAuthSession();
          const sessionUser = session?.authenticated ? extractUser(session) : null;
          if (session?.authenticated && !sessionUser) {
            throw new Error('Authenticated session response did not include a user');
          }
          if (active && sessionUser) {
            setUser(sessionUser);
            setIsAuthenticated(true);
          }
        } catch (error) {
          if (active && error.response?.status !== 401) {
            console.error('Unable to restore the server session.', error);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
        return;
      }

      setToken(storedToken);
      try {
        const currentUser = extractUser(await getCurrentUser());
        if (!currentUser) {
          throw new Error('Current-user response did not include a user');
        }
        if (active) {
          setUser(currentUser);
          setIsAuthenticated(true);
        }
      } catch {
        if (active) {
          clearAuth();
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, [clearAuth]);

  const login = useCallback(async (credentials) => {
    const response = await loginStaff(credentials);
    await saveAuth(response);
    return response;
  }, [saveAuth]);

  const register = useCallback(async (userData) => {
    const response = await registerStaff(userData);
    if (extractToken(response)) {
      await saveAuth(response);
    }
    return response;
  }, [saveAuth]);

  const verifyOtp = useCallback(async (verificationData) => {
    const response = await verifyOtpRequest(verificationData);
    await saveAuth(response);
    return response;
  }, [saveAuth]);

  const upgradeToEmployer = useCallback(async () => {
    const response = await upgradeToEmployerRequest();
    const updatedUser = extractUser(response);
    if (!updatedUser) {
      throw new Error('Employer upgrade response did not include a user');
    }
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutStaff();
    } catch (error) {
      console.error('Unable to end the server session.', error);
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const value = useMemo(() => ({
    user,
    token,
    loading,
    isAuthenticated,
    login,
    register,
    verifyOtp,
    upgradeToEmployer,
    logout,
    acceptToken
  }), [
    user,
    token,
    loading,
    isAuthenticated,
    login,
    register,
    verifyOtp,
    upgradeToEmployer,
    logout,
    acceptToken
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
