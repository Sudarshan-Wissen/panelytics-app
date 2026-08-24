import { useState } from 'react';
import { Link } from 'react-router-dom';
import { HeroVisual } from './HeroVisual';
import { RatioGuideModal } from './RatioGuideModal';
import styles from './Hero.module.css';

export function Hero() {
  const [isRatioGuideOpen, setIsRatioGuideOpen] = useState(false);

  return (
    <section className={styles.heroSection} aria-label="Panelytics Hero Introduction">
      {/* 1. Centered Hero Main Content */}
      <div className={styles.contentColumn}>
        {/* Pill Badge */}
        <div className={styles.pillBadge}>
          <svg
            className={styles.sparkleIcon}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
          </svg>
          <span>Wissen Interview Panel Analytics</span>
        </div>

        {/* Main Headline */}
        <h1 className={styles.headline}>
          Data-Driven Signals for <br />
          <span className={styles.gradientText}>Technical Hiring</span>
        </h1>

        {/* Description / Subtitle */}
        <p className={styles.subtitle}>
          Panelytics surfaces pass rates, hit ratios, and interviewer calibration gaps across R1, R2, and TechEd rounds via live API integrations or direct file uploads.
        </p>

        {/* Action CTAs */}
        <div className={styles.ctaGroup}>
          <Link to="/dashboard" className={styles.primaryCta}>
            <span>Explore Dashboard</span>
            <svg
              className={styles.btnIcon}
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </Link>

          {/* 2nd CTA: Show Ratio Guide */}
          <button
            className={styles.secondaryCta}
            onClick={() => setIsRatioGuideOpen(true)}
          >
            <svg
              className={styles.btnIcon}
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8v.01" />
            </svg>
            <span>Show ratio guide</span>
          </button>
        </div>
      </div>

      {/* 2. Prominent Larger Hero Visual Widget (Placed directly after CTAs) */}
      <div className={styles.visualWrapper}>
        <HeroVisual />
      </div>

      {/* 3. Info Bar Section with One-Line Description Above Bar */}
      <div className={styles.bottomSection}>
        <p className={styles.infoBarLead}>
          Built for scale — delivering real-time interviewer calibration and multi-round analytics
        </p>

        <div className={styles.bottomBarWrapper}>
          <div className={styles.statsRow}>
            <div className={styles.statCard}>
              <span className={styles.statValue}>API & File Upload</span>
              <span className={styles.statLabel}>Dual Ingestion Mode</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statValue}>R1 / R2 / TechEd</span>
              <span className={styles.statLabel}>Round Funnels</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statValue}>Hit Ratio</span>
              <span className={styles.statLabel}>Core Calibration</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statValue}>Real-Time</span>
              <span className={styles.statLabel}>Instant Analytics</span>
            </div>
          </div>
        </div>
      </div>

      {/* Ratio Guide Modal */}
      <RatioGuideModal
        isOpen={isRatioGuideOpen}
        onClose={() => setIsRatioGuideOpen(false)}
      />
    </section>
  );
}
