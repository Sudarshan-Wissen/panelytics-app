/**
 * Top bar on every page: logo, Home/Dashboard links, the signed-in user with Sign out, and the
 * theme toggle. Links and user controls show only once signed in.
 */
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../hooks/use-auth';
import { ThemeToggle } from './ThemeToggle';
import wissenShortLogo from '../../../assets/wissen-short-logo.png';
import styles from './Navbar.module.css';

export function Navbar() {
  const { status, user, signOut } = useAuth();
  const navigate = useNavigate();
  const signedIn = status === 'authenticated';

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <header className={styles.navbar}>
      <div className={styles.container}>
        {/* Left Side: Wissen Short Logo + Title & Subtext */}
        <div className={styles.brandSection}>
          <Link to="/" className={styles.brandLink} title="Panelytics Home">
            <div className={styles.logoWrapper} title="Wissen Technology">
              <img
                src={wissenShortLogo}
                alt="Wissen Logo"
                className={styles.logo}
              />
            </div>

            <div className={styles.titleGroup}>
              <h1 className={styles.title}>
                PANELYTICS
              </h1>
              <p className={styles.subtitle}>The Hiring Analyst</p>
            </div>
          </Link>
        </div>

        {/* Navigation Links — only once signed in; the login page shows just the brand */}
        {signedIn && (
        <nav className={styles.navLinks} aria-label="Main Navigation">
          <NavLink
            to="/"
            end
            title="Home"
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
            }
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
            <span className={styles.navLinkText}>Home</span>
          </NavLink>

          <NavLink
            to="/dashboard"
            title="Dashboard"
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
            }
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="7" height="9" x="3" y="3" rx="1"/>
              <rect width="7" height="5" x="14" y="3" rx="1"/>
              <rect width="7" height="9" x="14" y="12" rx="1"/>
              <rect width="7" height="5" x="3" y="16" rx="1"/>
            </svg>
            <span className={styles.navLinkText}>Dashboard</span>
          </NavLink>
        </nav>
        )}

        {/* Right Side: Signed-in user + Sign out, Theme Toggle */}
        <div className={styles.controlsSection}>
          {signedIn && user && (
            <div className={styles.userSection}>
              <span className={styles.userName} title={`Signed in as ${user.username}`}>
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
                <span className={styles.userNameText}>{user.username}</span>
              </span>
              <button
                type="button"
                className={styles.signOutButton}
                onClick={handleSignOut}
                title="Sign out"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                  <polyline points="16 17 21 12 16 7"/>
                  <line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
                <span className={styles.signOutText}>Sign out</span>
              </button>
            </div>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

