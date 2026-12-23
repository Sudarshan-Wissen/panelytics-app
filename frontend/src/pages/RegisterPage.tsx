/**
 * Self-service sign-up (/register), shown only when the backend reports registration on
 * (panelytics.registration.*; @wissen.com addresses only).
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, type Location } from 'react-router-dom';
import { ApiError, register } from '../api/client';
import { useAuth } from '../hooks/use-auth';
import { useAuthConfig } from '../hooks/use-auth-config';
import { AuthBrandPanel } from './LoginPage';
import styles from './LoginPage.module.css';

/**
 * Self-service sign-up. Only reachable from the login page when the backend reports
 * registration as on (GET /api/auth/config); the backend enforces the same rules again.
 */
export function RegisterPage() {
  const { status, signIn } = useAuth();
  const config = useAuthConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: Location } | null)?.from?.pathname;
  const redirectTo = fromPath && !['/login', '/register'].includes(fromPath) ? fromPath : '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const enabled = config?.registrationEnabled === true;

  useEffect(() => {
    if (enabled) emailRef.current?.focus();
  }, [enabled]);

  if (status === 'authenticated' && !submitting) {
    return <Navigate to={redirectTo} replace />;
  }

  const domain = config?.allowedEmailDomain ?? '';
  const minLength = config?.minPasswordLength ?? 12;

  const validate = (): string | null => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !password) return 'Enter your email and a password.';
    if (domain && !trimmed.endsWith(`@${domain}`)) return `Use your @${domain} email address.`;
    if (password.length < minLength) return `Password must be at least ${minLength} characters.`;
    if (password !== confirm) return 'The passwords do not match.';
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await register(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed. Please try again.');
      setSubmitting(false);
      return;
    }
    try {
      await signIn(email.trim().toLowerCase(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      // The account exists; only the automatic sign-in failed.
      if (import.meta.env.DEV) console.warn('[Panelytics] Automatic sign-in after registration failed', err);
      navigate('/login', { replace: true });
    }
  };

  return (
    <section className={styles.loginPage} aria-labelledby="register-heading">
      <div className={styles.shell}>
        <AuthBrandPanel />

        <div className={styles.formPanel}>
          <div className={styles.formHeader}>
            <h1 id="register-heading" className={styles.heading}>Create an account</h1>
            <p className={styles.subheading}>
              {domain ? `Register with your @${domain} email address.` : 'Register with your work email address.'}
            </p>
          </div>

          {config && !enabled && (
            <div className={styles.notice} role="status">
              Registration isn't available. Contact your Panelytics administrator if you need access.
            </div>
          )}

          {error && (
            <div id="register-error" className={styles.error} role="alert">
              <svg className={styles.alertIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5M12 16v.01" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          {enabled && (
            <form className={styles.form} onSubmit={handleSubmit} noValidate>
              <div className={styles.field}>
                <label htmlFor="register-email" className={styles.label}>Work email</label>
                <input
                  ref={emailRef}
                  id="register-email"
                  name="email"
                  type="email"
                  className={styles.input}
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={domain ? `name@${domain}` : undefined}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'register-error' : undefined}
                  disabled={submitting}
                  required
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="register-password" className={styles.label}>Password</label>
                <input
                  id="register-password"
                  name="password"
                  type="password"
                  className={styles.input}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="register-password-hint"
                  disabled={submitting}
                  required
                />
                <p id="register-password-hint" className={styles.fieldHint}>At least {minLength} characters.</p>
              </div>

              <div className={styles.field}>
                <label htmlFor="register-confirm" className={styles.label}>Confirm password</label>
                <input
                  id="register-confirm"
                  name="confirm"
                  type="password"
                  className={styles.input}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <button type="submit" className={styles.submit} disabled={submitting}>
                {submitting ? (
                  <>
                    <span className={styles.spinner} aria-hidden="true" />
                    <span>Creating account…</span>
                  </>
                ) : (
                  <span>Create account</span>
                )}
              </button>
            </form>
          )}

          <p className={styles.switchPrompt}>
            Already have an account?{' '}
            <Link to="/login" state={location.state} className={styles.switchLink}>Sign in</Link>
          </p>

          <p className={styles.footnote}>
            For authorised Wissen staff only.
          </p>
        </div>
      </div>
    </section>
  );
}

export default RegisterPage;
