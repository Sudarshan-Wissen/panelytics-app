/**
 * Decorative product preview beside the Home hero. Its panelists and figures are illustrative
 * constants, not data from the API.
 */
import { useState } from 'react';
import styles from './HeroVisual.module.css';

interface MetricItemData {
  name: string;
  score: number;
}

interface PanelistTab {
  id: string;
  label: string;
  signalBadge: string;
  summaryText: string;
  metrics: MetricItemData[];
}

const PANELYTICS_PREVIEW_TABS: PanelistTab[] = [
  {
    id: 'hit_ratio',
    label: 'Hit Ratio Signal',
    signalBadge: 'HIGH CALIBRATION',
    summaryText: '84.2% Hit Ratio • 19/22 Selected',
    metrics: [
      { name: 'Hit Ratio (Core Efficiency)', score: 84.2 },
      { name: 'Pass Rate (R1 / R2 Selection)', score: 38.5 },
      { name: 'Downstream Reject Rate (Low Gap)', score: 15.8 },
      { name: 'Panelist Calibration Index', score: 96.0 },
    ],
  },
  {
    id: 'round_funnel',
    label: 'Round Funnel',
    signalBadge: 'VERIFIED SIGNAL',
    summaryText: '42 Rounds • 19 TechEd Cleared',
    metrics: [
      { name: 'R2 Stage Clearance Rate', score: 61.9 },
      { name: 'TechEd Final Conversion', score: 73.1 },
      { name: 'Interviewer Consistency Rating', score: 92.4 },
      { name: 'Evaluation Rubric Accuracy', score: 94.8 },
    ],
  },
];

export function HeroVisual() {
  const [activeTabId, setActiveTabId] = useState<string>('hit_ratio');

  const activeTab = PANELYTICS_PREVIEW_TABS.find((t) => t.id === activeTabId) || PANELYTICS_PREVIEW_TABS[0];

  return (
    <div className={styles.visualCard}>
      {/* Panelist & Session Header */}
      <div className={styles.cardHeader}>
        <div className={styles.panelistInfo}>
          <div className={styles.avatar} aria-hidden="true">
            AV
          </div>
          <div className={styles.panelistMeta}>
            {/* Invented panelist: no real name belongs in a marketing sample. */}
            <span className={styles.panelistName}>Amit Verma</span>
            <span className={styles.panelistTrack}>System Design Track • 42 Interviews</span>
          </div>
        </div>

        <div className={styles.signalBadge}>
          <span className={styles.liveDot} />
          <span>Sample panel</span>
        </div>
      </div>

      {/* Category Tabs */}
      <div className={styles.tabsRow} role="tablist" aria-label="Panelytics metric views">
        {PANELYTICS_PREVIEW_TABS.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              className={`${styles.tabBtn} ${isActive ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTabId(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Metric Bars */}
      <div className={styles.metricsGrid}>
        {activeTab.metrics.map((metric) => (
          <div key={metric.name} className={styles.metricItem}>
            <div className={styles.metricLabelRow}>
              <span className={styles.metricName}>{metric.name}</span>
              <span className={styles.metricScore}>{metric.score}%</span>
            </div>
            <div className={styles.progressBarTrack}>
              <div
                className={styles.progressBarFill}
                style={{ width: `${metric.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Signal Summary Banner */}
      <div className={styles.consensusBox}>
        <div className={styles.consensusText}>
          <svg
            className={styles.checkIcon}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          <span>{activeTab.summaryText}</span>
        </div>
        <span className={styles.scoreBadge}>{activeTab.signalBadge}</span>
      </div>
    </div>
  );
}
