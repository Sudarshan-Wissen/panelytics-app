import { Link, NavLink } from 'react-router-dom';
import { ThemeToggle } from './ThemeToggle';
import wissenShortLogo from '../../../assets/wissen-short-logo.png';
import styles from './Navbar.module.css';

export function Navbar() {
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

        {/* Navigation Links */}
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

        {/* Right Side: Theme Toggle */}
        <div className={styles.controlsSection}>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

