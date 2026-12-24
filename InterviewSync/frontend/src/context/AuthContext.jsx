import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const LAST_ACTIVITY_KEY = 'interviewsync_last_activity';
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];

function readLastActivity() {
  const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function recordActivity() {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
}

function clearActivity() {
  localStorage.removeItem(LAST_ACTIVITY_KEY);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionMessage, setSessionMessage] = useState('');
  const lastWriteRef = useRef(0);

  const logout = useCallback((reason = '') => {
    setStoredToken('');
    clearActivity();
    setUser(null);
    setProfile(null);
    setSessionMessage(reason);
  }, []);

  const hydrateSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return;
    }

    const lastActivity = readLastActivity();
    if (lastActivity && Date.now() - lastActivity > IDLE_TIMEOUT_MS) {
      logout('You were logged out after 15 minutes of inactivity.');
      setLoading(false);
      return;
    }

    try {
      const data = await apiRequest('/auth/me');
      setUser(data.user);
      setProfile(data.profile);
      recordActivity();
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    hydrateSession();
  }, [hydrateSession]);

  // Monitor user interaction and automatically log out after 15 minutes of inactivity.
  useEffect(() => {
    if (!user) return undefined;

    if (!readLastActivity()) {
      recordActivity();
    }

    const handleActivity = () => {
      const now = Date.now();
      // Throttle localStorage writes to once every 5 seconds for performance.
      if (now - lastWriteRef.current > 5000) {
        lastWriteRef.current = now;
        recordActivity();
      }
    };

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }

    const checkInterval = setInterval(() => {
      const lastActivity = readLastActivity();
      if (lastActivity && Date.now() - lastActivity > IDLE_TIMEOUT_MS) {
        logout('You were logged out after 15 minutes of inactivity.');
      }
    }, 15000);

    return () => {
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleActivity);
      }
      clearInterval(checkInterval);
    };
  }, [user, logout]);

  const login = async (email, password) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setStoredToken(data.token);
    recordActivity();
    setSessionMessage('');
    setUser(data.user);
    setProfile(data.profile);
    return data.user;
  };

  const register = async (payload) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: payload,
    });
    setStoredToken(data.token);
    recordActivity();
    setSessionMessage('');
    setUser(data.user);
    setProfile(data.profile);
    return data.user;
  };

  const changePassword = async (currentPassword, newPassword) => {
    const data = await apiRequest('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    recordActivity();
    setUser(data.user);
    setProfile(data.profile);
    return data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        setProfile,
        loading,
        sessionMessage,
        clearSessionMessage: () => setSessionMessage(''),
        login,
        register,
        changePassword,
        logout,
        refreshSession: hydrateSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
