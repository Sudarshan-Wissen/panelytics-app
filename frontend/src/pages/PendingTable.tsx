/**
 * Pending Candidates tab: candidates with no final outcome yet (see the component doc below).
 */
import { useEffect, useMemo, useState } from 'react';
import type { PendingCandidateResponse } from '../api/types';
import { PENDING_COLUMN_INFO as INFO } from '../utils/columnInfo';
import { periodLabel, type PeriodSelection } from '../utils/dashboardShared';
import styles from './DashboardPage.module.css';
import gridStyles from './ResultsGrid.module.css';

const PAGE_SIZE = 20;
const ROUND_LABEL: Record<string, string> = { R1: 'R1', R2: 'R2', TECHED: 'TechEd' };

export interface PendingTableProps {
  rows: PendingCandidateResponse[] | null;
  loading: boolean;
  error: string | null;
  period: PeriodSelection;
}

/**
 * The Pending tab (docs/FUNCTIONAL_SPEC.md, Dashboard behaviour): every candidate whose final
 * outcome is still Pending, with the panelist who passed them in the latest round they passed and
 * how long they've waited — longest first, as the API returns them. Follows the Time Period filter.
 */
export function PendingTable({ rows, loading, error, period }: PendingTableProps) {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setPage(1);
  }, [rows, searchQuery]);

  const filtered = useMemo(() => {
    if (!rows) return null;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((r) =>
      [r.candidateName, r.candidate, r.panelistName, r.panelistEmail, ...r.skills]
        .filter((v): v is string => Boolean(v))
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }, [rows, searchQuery]);

  const totalPages = filtered ? Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)) : 1;
  const paged = filtered ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : [];
  const rangeStart = filtered && filtered.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = filtered ? Math.min(page * PAGE_SIZE, filtered.length) : 0;

  return (
    <section className={styles.tableContainer}>
      <div className={styles.tableHeader}>
        <div>
          <h2 className={styles.tableTitle}>Pending Candidates</h2>
          <p className={styles.tableSubtitle}>
            {rows
              ? `${rows.length} candidate${rows.length === 1 ? '' : 's'} still awaiting a final outcome, ${periodLabel(period)}. Longest wait first.`
              : 'Upload an Excel workbook above and ingest it to see pending candidates here.'}
          </p>
        </div>
        {rows && rows.length > 0 && (
          <div className={styles.tableHeaderActions}>
            <div className={styles.searchInputWrapper}>
              <svg
                className={styles.searchIcon}
                xmlns="http://www.w3.org/2000/svg"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                id="pending-search"
                type="text"
                className={styles.searchInput}
                placeholder="Search candidate, panelist, skill…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search pending candidates"
              />
            </div>
          </div>
        )}
      </div>

      <div className={styles.tableWrapper}>
        {loading && <p className={styles.tableEmptyState}>Loading pending candidates…</p>}
        {!loading && error && <p className={`${styles.tableEmptyState} ${styles.tableEmptyStateError}`}>{error}</p>}
        {!loading && !error && rows && rows.length === 0 && (
          <p className={styles.tableEmptyState}>No pending candidates in the selected period.</p>
        )}
        {!loading && !error && filtered && rows && rows.length > 0 && filtered.length === 0 && (
          <p className={styles.tableEmptyState}>No pending candidates match "{searchQuery.trim()}".</p>
        )}
        {!loading && !error && paged.length > 0 && (
          <table className={styles.detailTable}>
            <thead>
              <tr>
                <th title={INFO.candidate}>Candidate</th>
                <th title={INFO.skill}>Skill</th>
                <th title={INFO.lastRoundPassed}>Last round passed</th>
                <th title={INFO.panelist}>Panelist</th>
                <th title={INFO.daysWaiting}>Days waiting</th>
                <th title={INFO.reason}>Reason</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((r) => (
                <tr key={r.candidate}>
                  <td>
                    <span className={styles.panelistName}>{r.candidateName || r.candidate}</span>
                    {r.candidateName && <span className={gridStyles.truncateCell}>{r.candidate}</span>}
                  </td>
                  <td>
                    {r.skills.length > 0 ? <span className={styles.skillMini}>{r.skills.join(', ')}</span> : '—'}
                  </td>
                  <td className={styles.mono}>{r.lastRoundPassed ? (ROUND_LABEL[r.lastRoundPassed] ?? r.lastRoundPassed) : '—'}</td>
                  <td>{r.panelistName ?? '—'}</td>
                  <td className={styles.mono}>{r.daysWaiting ?? '—'}</td>
                  <td title={r.comments || undefined}>{r.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {filtered && filtered.length > PAGE_SIZE && (
        <div className={styles.paginationBar}>
          <span className={styles.paginationSummary}>
            Showing {rangeStart}–{rangeEnd} of {filtered.length}
          </span>
          <div className={styles.paginationControls}>
            <button className={styles.paginationBtn} onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
              Previous
            </button>
            <span className={styles.paginationPage}>
              Page {page} of {totalPages}
            </span>
            <button
              className={styles.paginationBtn}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default PendingTable;
