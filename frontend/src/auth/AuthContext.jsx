import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, getToken, onUnauthorised, setToken } from '../lib/api';
import { forgetBrand, rememberBrand } from '../lib/branding';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  const clear = useCallback(() => {
    setToken(null);
    forgetBrand();
    setSession(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setSession(null);
      setLoading(false);
      return null;
    }

    try {
      const me = await api('/auth/me');
      rememberBrand(me);
      setSession(me);
      return me;
    } catch {
      clear();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clear]);

  useEffect(() => {
    onUnauthorised(clear);
    refresh();
  }, [clear, refresh]);

  const login = useCallback(async (loginId, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { login_id: loginId, password } });
    setToken(data.token);
    rememberBrand(data);
    setSession(data);
    return data;
  }, []);

  const completeFirstLogin = useCallback(async (loginId, password) => {
    const data = await api('/auth/complete-first-login', {
      method: 'POST',
      body: { login_id: loginId, password },
    });
    rememberBrand(data);
    setSession(data);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      clear();
    }
  }, [clear]);

  // the api raises the token with the answer, but the new admin signs in for themselves: this page
  // only opens the canteen. Taking the token here would walk them past the portal and straight
  // onto the setup gate, so the token is dropped and the session stays as it was (signed out).
  const registerCanteen = useCallback(async (data) => {
    const created = await api('/auth/register-canteen', { method: 'POST', body: data });
    return created;
  }, []);

  const value = useMemo(
    () => ({ session, loading, login, logout, refresh, completeFirstLogin, registerCanteen }),
    [session, loading, login, logout, refresh, completeFirstLogin, registerCanteen],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}

/**
 * The session where a provider is above, and nothing at all where there is none. A sheet is the
 * one thing that must draw anywhere — the design lab and the tests open it on its own — so it
 * reads the session this way and, with no provider, it simply opens on the app.
 */
export function useOptionalAuth() {
  return useContext(AuthContext);
}
