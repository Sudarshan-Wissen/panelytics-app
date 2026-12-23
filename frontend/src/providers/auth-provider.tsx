/**
 * Session context: loads the signed-in user on start, exposes signIn/signOut, and sends the user
 * back to /login when any API call answers 401 (setUnauthorizedHandler in api/client.ts).
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  fetchCurrentUser,
  login as apiLogin,
  logout as apiLogout,
  setUnauthorizedHandler,
  type CurrentUser,
} from '../api/client';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthProviderState {
  status: AuthStatus;
  user: CurrentUser | null;
  /** True when a signed-in session ended on its own (expired / server restart), not via Sign out. */
  sessionExpired: boolean;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthProviderContext = createContext<AuthProviderState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const statusRef = useRef<AuthStatus>('loading');

  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then((current) => {
        if (cancelled) return;
        setUser(current);
        setStatus(current ? 'authenticated' : 'anonymous');
      })
      .catch((err) => {
        // Backend unreachable — show the login page; signing in will surface the error.
        if (import.meta.env.DEV) console.warn('[Panelytics] Could not read the current session', err);
        if (!cancelled) setStatus('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (statusRef.current === 'authenticated') setSessionExpired(true);
      setUser(null);
      setStatus('anonymous');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const current = await apiLogin(username, password);
    setSessionExpired(false);
    setUser(current);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    await apiLogout();
    setSessionExpired(false);
    setUser(null);
    setStatus('anonymous');
  }, []);

  return (
    <AuthProviderContext.Provider value={{ status, user, sessionExpired, signIn, signOut }}>
      {children}
    </AuthProviderContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthProviderContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
