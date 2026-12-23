/**
 * Sign-in page (/login) and the brand panel it shares with RegisterPage. Interim username/password
 * login against PANELYTICS_USERS until Entra ID SSO (Phase 5).
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, type Location } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../hooks/use-auth';
import { useAuthConfig } from '../hooks/use-auth-config';
import wissenShortLogo from '../assets/wissen-short-logo.png';
import styles from './LoginPage.module.css';

const HIGHLIGHTS = [
  'Pass Rate and Hit Ratio for every panelist',
  'R1 → R2 → TechEd funnel drop-off',
  'A Panel Score benchmarked against the round median',
];

/** The navy pitch panel beside the form; shared with RegisterPage. */
export function AuthBrandPanel() {
  return (
    <aside className={styles.brandPanel} aria-hidden="true">
      <div className={styles.brandTop}>
        <img src={wissenShortLogo} alt="" className={styles.brandLogo} />
        <div>
          <p className={styles.brandName}>PANELYTICS</p>
          <p className={styles.brandTagline}>The Hiring Analyst</p>
        </div>
      </div>

      <div className={styles.brandBody}>
        <h2 className={styles.brandHeadline}>
          Data-driven signals for <span className={styles.brandAccent}>technical hiring</span>
        </h2>
        <ul className={styles.highlights}>
          {HIGHLIGHTS.map((item) => (
            <li key={item} className={styles.highlight}>
              <svg className={styles.checkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className={styles.brandFoot}>Wissen Interview Panel Analytics</p>
    </aside>
  );
}

export function LoginPage() {
  const { status, sessionExpired, signIn } = useAuth();
  const authConfig = useAuthConfig();
  const navigate = useNavigate();
  const location = useLocation();
  // Where RequireAuth bounced the user from; never send them back to /login itself.
  const fromPath = (location.state as { from?: Location } | null)?.from?.pathname;
  const redirectTo = fromPath && fromPath !== '/login' ? fromPath : '/';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    usernameRef.current?.focus();
  }, []);

  if (status === 'authenticated' && !submitting) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await signIn(username.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed. Please try again.');
      setPassword('');
      setSubmitting(false);
    }
  };

  const handlePasswordKey = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(event.getModifierState('CapsLock'));
  };

  return (
    <section className={styles.loginPage} aria-labelledby="login-heading">
      <div className={styles.shell}>
        <AuthBrandPanel />

        <div className={styles.formPanel}>
          <div className={styles.formHeader}>
            <h1 id="login-heading" className={styles.heading}>Sign in</h1>
            <p className={styles.subheading}>Use the account your Panelytics administrator set up for you.</p>
          </div>

          {sessionExpired && !error && (
            <div className={styles.notice} role="status">
              Your session has ended. Sign in again to continue.
            </div>
          )}

          {error && (
            <div id="login-error" className={styles.error} role="alert">
              <svg className={styles.alertIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5M12 16v.01" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.field}>
              <label htmlFor="login-username" className={styles.label}>Username</label>
              <input
                ref={usernameRef}
                id="login-username"
                name="username"
                type="text"
                className={styles.input}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                disabled={submitting}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="login-password" className={styles.label}>Password</label>
              <div className={styles.passwordWrap}>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className={`${styles.input} ${styles.passwordInput}`}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={handlePasswordKey}
                  onKeyUp={handlePasswordKey}
                  onBlur={() => setCapsLockOn(false)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={[error ? 'login-error' : '', capsLockOn ? 'login-capslock' : ''].filter(Boolean).join(' ') || undefined}
                  disabled={submitting}
                  required
                />
                <button
                  type="button"
                  className={styles.revealButton}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  disabled={submitting}
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
              {capsLockOn && (
                <p id="login-capslock" className={styles.hint}>Caps Lock is on.</p>
              )}
            </div>

            <button type="submit" className={styles.submit} disabled={submitting}>
              {submitting ? (
                <>
                  <span className={styles.spinner} aria-hidden="true" />
                  <span>Signing in…</span>
                </>
              ) : (
                <span>Sign in</span>
              )}
            </button>
          </form>

          {authConfig?.registrationEnabled && (
            <p className={styles.switchPrompt}>
              New to Panelytics?{' '}
              <Link to="/register" state={location.state} className={styles.switchLink}>Create an account</Link>
            </p>
          )}

          <p className={styles.footnote}>
            For authorised Wissen staff only. Contact your Panelytics administrator if you need access.
          </p>
        </div>
      </div>
    </section>
  );
}

export default LoginPage;
