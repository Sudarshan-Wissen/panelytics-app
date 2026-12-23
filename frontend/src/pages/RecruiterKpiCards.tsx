/**
 * The four KPI cards shown above the Recruiter Stats table, totalled from the recruiter rows.
 */
import type { RecruiterRowResponse } from '../api/types';
import { periodLabel, type PeriodSelection } from '../utils/dashboardShared';
import styles from './DashboardPage.module.css';

/**
 * The KPI strip while the Recruiters tab is open (docs/PRD_RECRUITER_ANALYSIS.md §7.2) — the same
 * kpiCard markup as the panel cards. Totals are summed from the rows, so they match the grid.
 * Overall Conversion is total Selected ÷ total resolved, not an average of row rates, and the
 * Interviews card's "per hire overall" line is total interviews ÷ total Selected on the same basis.
 */
export function RecruiterKpiCards({
  rows,
  period,
  includePending,
}: {
  rows: RecruiterRowResponse[] | null;
  period: PeriodSelection;
  includePending: boolean;
}) {
  const named = rows?.filter((r) => !r.unassigned) ?? [];
  const unassigned = rows?.find((r) => r.unassigned);
  const sum = (pick: (r: RecruiterRowResponse) => number) => rows?.reduce((total, r) => total + pick(r), 0) ?? 0;

  const candidates = sum((r) => r.candidates);
  const interviews = sum((r) => r.interviews);
  const selected = sum((r) => r.selected);
  const resolved = sum((r) => r.selected + r.rejected + (includePending ? r.pending : 0));
  const conversion = rows && resolved > 0 ? (100 * selected) / resolved : null;
  // Total interviews ÷ total selected, like Overall Conversion: not an average of the row ratios,
  // which would weight a recruiter with 2 interviews the same as one with 200.
  const perHire = rows && selected > 0 ? interviews / selected : null;

  return (
    <section className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <div className={styles.kpiHeader}>
          <span className={styles.kpiTitle}>Recruiters</span>
          <div className={styles.kpiIconWrapper}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            </svg>
          </div>
        </div>
        <div className={styles.kpiValue}>{rows ? named.length : '—'}</div>
        <div className={styles.kpiFooter}>
          <span className={styles.trendNeutral}>
            {!rows
              ? 'No data yet'
              : unassigned
                ? `Plus ${unassigned.candidates} unassigned candidate${unassigned.candidates === 1 ? '' : 's'}`
                : 'In selected period'}
          </span>
        </div>
      </div>

      <div className={styles.kpiCard}>
        <div className={styles.kpiHeader}>
          <span className={styles.kpiTitle}>Candidates</span>
          <div className={styles.kpiIconWrapper}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
        </div>
        <div className={styles.kpiValue}>{rows ? candidates : '—'}</div>
        <div className={styles.kpiFooter}>
          <span className={styles.trendNeutral}>{rows ? periodLabel(period) : 'Upload a file to see live data'}</span>
        </div>
      </div>

      <div className={styles.kpiCard}>
        <div className={styles.kpiHeader}>
          <span className={styles.kpiTitle}>Interviews</span>
          <div className={styles.kpiIconWrapper}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 6v6l4 2" />
            </svg>
          </div>
        </div>
        <div className={styles.kpiValue}>{rows ? interviews : '—'}</div>
        <div className={styles.kpiFooter}>
          <span className={styles.trendNeutral}>
            {rows
              ? `R1 ${sum((r) => r.r1Interviews)} · R2 ${sum((r) => r.r2Interviews)} · TechEd ${sum((r) => r.techEdInterviews)}`
              : 'No data yet'}
          </span>
          {perHire !== null && (
            <span
              className={`${styles.trendNeutral} ${styles.kpiFooterLine}`}
              title="Interviews per Hire: total interviews ÷ total selected, across every recruiter"
            >
              {perHire.toFixed(1)} per hire overall
            </span>
          )}
        </div>
      </div>

      <div className={styles.kpiCard}>
        <div className={styles.kpiHeader}>
          <span className={styles.kpiTitle}>Overall Conversion Rate</span>
          <div className={styles.kpiIconWrapper}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </div>
        </div>
        <div className={styles.kpiValue}>{conversion !== null ? `${conversion.toFixed(1)}%` : '—'}</div>
        <div className={styles.kpiFooter}>
          <span className={styles.trendNeutral}>{rows ? `${selected} of ${resolved} selected` : 'No data yet'}</span>
        </div>
      </div>
    </section>
  );
}

export default RecruiterKpiCards;
