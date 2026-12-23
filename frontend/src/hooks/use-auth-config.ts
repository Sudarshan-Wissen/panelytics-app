/**
 * Reads GET /api/auth/config once: whether self-service registration is switched on, which decides
 * if the login page links to /register.
 */
import { useEffect, useState } from 'react';
import { fetchAuthConfig, type AuthConfig } from '../api/client';

/** The backend's public sign-in settings; null while loading or if the backend is unreachable. */
export function useAuthConfig(): AuthConfig | null {
  const [config, setConfig] = useState<AuthConfig | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAuthConfig()
      .then((value) => {
        if (!cancelled) setConfig(value);
      })
      .catch((err) => {
        // Unreachable backend: leave registration hidden; signing in will surface the error.
        if (import.meta.env.DEV) console.warn('[Panelytics] Could not read /api/auth/config', err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return config;
}
