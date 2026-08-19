import { ThemeToggle } from './ThemeToggle';
import wissenShortLogo from '../../../assets/wissen-short-logo.png';
import styles from './Navbar.module.css';

export function Navbar() {
  return (
    <header className={styles.navbar}>
      <div className={styles.container}>
        {/* Left Side: Wissen Short Logo + Title & Subtext */}
        <div className={styles.brandSection}>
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
        </div>

        {/* Right Side: Theme Toggle */}
        <div className={styles.controlsSection}>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
