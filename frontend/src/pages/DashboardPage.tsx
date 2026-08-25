import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import { ApiError, fetchStats, uploadWorkbook } from '../api/client';
import type { AggregatedRowResponse, GroupDimension, UploadResponse } from '../api/types';
import styles from './DashboardPage.module.css';

type GroupByOption = 'panelist' | 'skill' | 'round' | 'director';
type PeriodOption = '30d' | '90d' | 'all';

const GROUP_DIMENSION: Record<GroupByOption, GroupDimension> = {
  panelist: 'PANELIST',
  skill: 'SKILL',
  round: 'ROUND',
  director: 'DIRECTOR',
};

const GROUP_LABEL: Record<GroupByOption, string> = {
  panelist: 'Panelist',
  skill: 'Skill',
  round: 'Round',
  director: 'Director',
};

const PERIOD_LABEL: Record<PeriodOption, string> = {
  '30d': 'Last 30 Days',
  '90d': 'Last Quarter',
  all: 'All Time',
};

function periodToRange(period: PeriodOption): { from?: string; to?: string } {
  if (period === 'all') return {};
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (period === '30d' ? 30 : 90));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

function rowLabel(row: AggregatedRowResponse): string {
  return row.panelist ?? row.skill ?? row.round ?? row.director ?? 'Unassigned';
}

/**
 * Ported from panel_hit_ratio_tool.html's getSignal() — the original tool's
 * calibration-signal thresholds, carried over so this reads the same way
 * management already knows it from the prototype.
 */
function getSignal(row: AggregatedRowResponse): { label: string; className: string } {
  if (row.passes < 5) return { label: 'Low sample', className: styles.signalNeutral };
  if (row.hitRatioPct === null) return { label: 'Computing…', className: styles.signalNeutral };
  if (row.hitRatioPct >= 50) return { label: 'Strong', className: styles.signalGood };
  if (row.hitRatioPct >= 30) return { label: 'Watch', className: styles.signalWatch };
  return { label: 'Miscalibrated', className: styles.signalPoor };
}

function weightedAverage(
  rows: AggregatedRowResponse[],
  pick: (row: AggregatedRowResponse) => number | null
): number | null {
  let weightedSum = 0;
  let weightTotal = 0;
  for (const row of rows) {
    const value = pick(row);
    if (value === null || row.interviews === 0) continue;
    weightedSum += value * row.interviews;
    weightTotal += row.interviews;
  }
  return weightTotal === 0 ? null : weightedSum / weightTotal;
}

interface UploadedFileMeta {
  file: File;
  name: string;
  size: string;
  uploadedAt: string;
}

type IngestStatus = 'idle' | 'uploading' | 'success' | 'error';

export function DashboardPage() {
  const [groupBy, setGroupBy] = useState<GroupByOption>('panelist');
  const [period, setPeriod] = useState<PeriodOption>('30d');

  // Data Ingestion Toggle state: 'api' | 'file'
  const [ingestionMode, setIngestionMode] = useState<'api' | 'file'>('api');
  // API Health status: 'connected' | 'error' | 'syncing'
  const [apiStatus, setApiStatus] = useState<'connected' | 'error' | 'syncing'>('connected');
  // File state
  const [uploadedFile, setUploadedFile] = useState<UploadedFileMeta | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Sheet names the backend needs to locate the two tabs inside the workbook.
  // Defaults match the sample workbook (Book 35.xlsx) used to exercise this locally.
  const [r1r2Sheet, setR1r2Sheet] = useState('R1_R2');
  const [techEdSheet, setTechEdSheet] = useState('TechEd');
  const [ingestStatus, setIngestStatus] = useState<IngestStatus>('idle');
  const [ingestResult, setIngestResult] = useState<UploadResponse | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  // Live stats, populated from /api/stats once a workbook has been ingested successfully.
  const [statsRows, setStatsRows] = useState<AggregatedRowResponse[] | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [hasLiveData, setHasLiveData] = useState(false);
  const [statsRefreshToken, setStatsRefreshToken] = useState(0);

  useEffect(() => {
    if (!hasLiveData) return;
    let cancelled = false;
    (async () => {
      setStatsLoading(true);
      setStatsError(null);
      try {
        const { from, to } = periodToRange(period);
        const rows = await fetchStats({ groupBy: GROUP_DIMENSION[groupBy], from, to, includePending: true });
        if (!cancelled) setStatsRows(rows);
      } catch (err) {
        if (!cancelled) {
          setStatsError(err instanceof ApiError ? err.message : 'Unexpected error while loading stats.');
        }
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupBy, period, hasLiveData, statsRefreshToken]);

  const handleFileUpload = (file: File) => {
    setUploadedFile({
      file,
      name: file.name,
      size: `${(file.size / 1024).toFixed(1)} KB`,
      uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    setIngestStatus('idle');
    setIngestResult(null);
    setIngestError(null);
  };

  const handleIngest = async () => {
    if (!uploadedFile || !r1r2Sheet.trim()) return;
    setIngestStatus('uploading');
    setIngestError(null);
    try {
      const result = await uploadWorkbook(uploadedFile.file, r1r2Sheet.trim(), techEdSheet);
      if (result.message.toLowerCase().startsWith('ingestion failed')) {
        setIngestStatus('error');
        setIngestError(result.message);
        return;
      }
      setIngestResult(result);
      setIngestStatus('success');
      setHasLiveData(true);
      // Sample/historical workbooks rarely fall inside the last 30 days — default
      // to All Time on a fresh ingest so the upload doesn't appear to produce nothing.
      setPeriod('all');
      setStatsRefreshToken((token) => token + 1);
    } catch (err) {
      setIngestStatus('error');
      setIngestError(err instanceof ApiError ? err.message : 'Unexpected error while uploading the file.');
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const triggerApiError = () => {
    setApiStatus('error');
    setIngestionMode('file');
  };

  const restoreApi = () => {
    setApiStatus('connected');
    setIngestionMode('api');
  };

  const totalInterviews = statsRows?.reduce((sum, row) => sum + row.interviews, 0) ?? 0;
  const totalPasses = statsRows?.reduce((sum, row) => sum + row.passes, 0) ?? 0;
  const overallHitRatio = statsRows ? weightedAverage(statsRows, (row) => row.hitRatioPct) : null;
  const overallPassRate = statsRows ? weightedAverage(statsRows, (row) => row.passRatePct) : null;

  return (
    <div className={styles.dashboardPage}>
      {/* 1. Header Section */}
      <section className={styles.headerSection}>
        <div className={styles.headerTop}>
          <div className={styles.titleGroup}>
            <h1 className={styles.pageTitle}>
              Hiring Analytics Dashboard
              <span className={styles.badge}>
                <span className={styles.pulseDot} />
                {ingestionMode === 'api' ? 'Live API Connected' : 'Excel File Mode'}
              </span>
            </h1>
            <p className={styles.pageSubtitle}>
              Real-time calibration metrics, interviewer hit ratios, and multi-round recruitment funnel tracking.
            </p>
          </div>

          {/* Single-Select Toggle Approach (One data source active at a time) */}
          <div className={styles.modeSwitcherWrapper}>
            <div className={styles.modeSwitcher} role="tablist" aria-label="Data Ingestion Source Mode">
              <button
                role="tab"
                aria-selected={ingestionMode === 'api'}
                className={`${styles.modeBtn} ${ingestionMode === 'api' ? styles.modeBtnActive : ''}`}
                onClick={() => {
                  if (apiStatus === 'error') restoreApi();
                  else setIngestionMode('api');
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                  <path d="M21 3v5h-5" />
                </svg>
                Live API Mode
              </button>

              <button
                role="tab"
                aria-selected={ingestionMode === 'file'}
                className={`${styles.modeBtn} ${ingestionMode === 'file' ? styles.modeBtnActive : ''}`}
                onClick={() => setIngestionMode('file')}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                Excel Upload
              </button>
            </div>

            {ingestionMode === 'api' && apiStatus === 'connected' && (
              <button
                className={styles.simulateErrorBtn}
                title="Simulate API connection failure"
                onClick={triggerApiError}
              >
                Simulate API Error
              </button>
            )}
          </div>
        </div>

        {/* 2. Active Data Source Status Banner */}
        {ingestionMode === 'api' && apiStatus === 'connected' && (
          <div className={`${styles.sourceBanner} ${styles.sourceBannerApi}`}>
            <div className={styles.bannerContent}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
              <div>
                <span className={styles.bannerTitle}>Active Data Source: Live Wissen Ingestion API</span>
                <span className={styles.bannerSubtext}> — Auto-syncing R1, R2, and TechEd rounds in real time.</span>
              </div>
            </div>
            <button className={styles.switchModeLink} onClick={() => setIngestionMode('file')}>
              Switch to File Mode →
            </button>
          </div>
        )}

        {apiStatus === 'error' && (
          <div className={`${styles.sourceBanner} ${styles.sourceBannerError}`}>
            <div className={styles.bannerContent}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <div>
                <span className={styles.bannerTitle}>API Connection Unavailable</span>
                <span className={styles.bannerSubtext}> — Switched to Excel File Ingestion Mode. Drop your file below.</span>
              </div>
            </div>
            <button className={styles.switchModeLink} onClick={restoreApi}>
              Retry API Connection
            </button>
          </div>
        )}

        {ingestionMode === 'file' && apiStatus !== 'error' && (
          <div className={`${styles.sourceBanner} ${styles.sourceBannerFile}`}>
            <div className={styles.bannerContent}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <div>
                <span className={styles.bannerTitle}>Active Data Source: Manual Excel Ingestion</span>
                <span className={styles.bannerSubtext}> — Upload a new .xlsx file anytime to refresh analytics.</span>
              </div>
            </div>
            <button className={styles.switchModeLink} onClick={() => setIngestionMode('api')}>
              Switch to Live API →
            </button>
          </div>
        )}
      </section>

      {/* 3. Excel File Upload Interface (Only displayed when File Mode is toggled active) */}
      {ingestionMode === 'file' && (
        <section className={styles.uploadSection}>
          <div className={styles.uploadHeader}>
            <h2 className={styles.uploadTitle}>Upload Panel Statistics File (.xlsx)</h2>
            {ingestStatus === 'success' && (
              <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 600 }}>
                ✓ File Ingested
              </span>
            )}
          </div>

          {!uploadedFile ? (
            <div
              className={`${styles.uploadDropzone} ${isDragOver ? styles.uploadDropzoneActive : ''}`}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
            >
              <input
                type="file"
                accept=".xlsx,.xls"
                className={styles.fileInput}
                onChange={handleFileInputChange}
              />
              <svg
                className={styles.uploadIcon}
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <p className={styles.uploadTextMain}>
                Drag & drop your Excel file here, or click to browse
              </p>
              <p className={styles.uploadTextSub}>
                Supports standard Wissen Panelytics workbook (.xlsx) with R1, R2, and TechEd sheets
              </p>
            </div>
          ) : (
            <div className={styles.fileCard}>
              <div className={styles.fileMeta}>
                <svg className={styles.fileIcon} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                  <polyline points="10 9 9 9 8 9" />
                </svg>
                <div>
                  <span className={styles.fileName}>{uploadedFile.name}</span>
                  <div className={styles.fileDetails}>
                    <span>{uploadedFile.size}</span> • <span>Uploaded at {uploadedFile.uploadedAt}</span>
                  </div>
                </div>
              </div>

              <button
                className={styles.removeFileBtn}
                title="Remove file and upload another"
                onClick={() => {
                  setUploadedFile(null);
                  setIngestStatus('idle');
                  setIngestResult(null);
                  setIngestError(null);
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          )}

          {uploadedFile && (
            <div className={styles.ingestPanel}>
              <div className={styles.sheetInputRow}>
                <label className={styles.sheetInputLabel}>
                  R1/R2 sheet name
                  <input
                    type="text"
                    className={styles.sheetInput}
                    value={r1r2Sheet}
                    onChange={(e) => setR1r2Sheet(e.target.value)}
                    placeholder="e.g. R1_R2"
                  />
                </label>
                <label className={styles.sheetInputLabel}>
                  TechEd sheet name (optional)
                  <input
                    type="text"
                    className={styles.sheetInput}
                    value={techEdSheet}
                    onChange={(e) => setTechEdSheet(e.target.value)}
                    placeholder="e.g. TechEd"
                  />
                </label>
                <button
                  className={styles.ingestBtn}
                  onClick={handleIngest}
                  disabled={ingestStatus === 'uploading' || !r1r2Sheet.trim()}
                >
                  {ingestStatus === 'uploading' ? 'Ingesting…' : 'Ingest File'}
                </button>
              </div>

              {ingestStatus === 'success' && ingestResult && (
                <div className={`${styles.ingestStatus} ${styles.ingestStatusSuccess}`}>
                  {ingestResult.message} ({ingestResult.rowsExcluded} row
                  {ingestResult.rowsExcluded === 1 ? '' : 's'} excluded)
                </div>
              )}
              {ingestStatus === 'error' && ingestError && (
                <div className={`${styles.ingestStatus} ${styles.ingestStatusError}`}>{ingestError}</div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 4. Key Performance Indicators Grid */}
      <section className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>Total Interviews</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
          </div>
          <div className={styles.kpiValue}>{statsRows ? totalInterviews : '—'}</div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendNeutral}>
              {statsRows ? PERIOD_LABEL[period] : 'Upload a file to see live data'}
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>Overall Hit Ratio</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
            </div>
          </div>
          <div className={styles.kpiValue}>
            {overallHitRatio !== null ? `${overallHitRatio.toFixed(1)}%` : '—'}
          </div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendNeutral}>
              {overallHitRatio === null
                ? 'No data yet'
                : overallHitRatio >= 50
                  ? 'Strong'
                  : overallHitRatio >= 30
                    ? 'Watch'
                    : 'Miscalibrated'}
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>Overall Pass Rate</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            </div>
          </div>
          <div className={styles.kpiValue}>
            {overallPassRate !== null ? `${overallPassRate.toFixed(1)}%` : '—'}
          </div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendNeutral}>
              {statsRows ? `${totalPasses} of ${totalInterviews} passed` : 'No data yet'}
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>{GROUP_LABEL[groupBy]}s</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            </div>
          </div>
          <div className={styles.kpiValue}>{statsRows ? statsRows.length : '—'}</div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendNeutral}>{statsRows ? 'In selected period' : 'No data yet'}</span>
          </div>
        </div>
      </section>

      {/* 5. Filter & Group By Bar */}
      <section className={styles.filterBar}>
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Group By:</span>
          <div className={styles.segmentedControl}>
            {(Object.keys(GROUP_LABEL) as GroupByOption[]).map((mode) => (
              <button
                key={mode}
                className={`${styles.segmentBtn} ${groupBy === mode ? styles.segmentBtnActive : ''}`}
                onClick={() => setGroupBy(mode)}
              >
                {GROUP_LABEL[mode]}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Time Period:</span>
          <div className={styles.segmentedControl}>
            {(Object.keys(PERIOD_LABEL) as PeriodOption[]).map((p) => (
              <button
                key={p}
                className={`${styles.segmentBtn} ${period === p ? styles.segmentBtnActive : ''}`}
                onClick={() => setPeriod(p)}
              >
                {PERIOD_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Panel Analytics Table */}
      <section className={styles.tableContainer}>
        <div className={styles.tableHeader}>
          <div>
            <h2 className={styles.tableTitle}>Interviewer Hit Ratio & Calibration</h2>
            <p className={styles.tableSubtitle}>
              {statsRows
                ? `Showing ${statsRows.length} ${GROUP_LABEL[groupBy].toLowerCase()}${statsRows.length === 1 ? '' : 's'}, grouped by ${GROUP_LABEL[groupBy].toLowerCase()}, ${PERIOD_LABEL[period].toLowerCase()}.`
                : 'Upload an Excel workbook above and ingest it to see real analytics here.'}
            </p>
          </div>
        </div>

        <div className={styles.tableWrapper}>
          {statsLoading && <p className={styles.tableEmptyState}>Loading stats…</p>}
          {!statsLoading && statsError && (
            <p className={`${styles.tableEmptyState} ${styles.tableEmptyStateError}`}>{statsError}</p>
          )}
          {!statsLoading && !statsError && !statsRows && (
            <p className={styles.tableEmptyState}>
              No data yet. Switch to Excel Upload above and ingest a file to populate this table.
            </p>
          )}
          {!statsLoading && !statsError && statsRows && statsRows.length === 0 && (
            <p className={styles.tableEmptyState}>No rows match the selected group-by and time period.</p>
          )}
          {!statsLoading && !statsError && statsRows && statsRows.length > 0 && (
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>{GROUP_LABEL[groupBy]}</th>
                  <th>Interviews</th>
                  <th>Passes</th>
                  <th>Cleared R2</th>
                  <th>Cleared TechEd</th>
                  <th>Pass Rate</th>
                  <th>Hit Ratio</th>
                  <th>Selected</th>
                  <th>Rejected</th>
                  <th>Pending</th>
                  <th>Signal</th>
                </tr>
              </thead>
              <tbody>
                {statsRows.map((row, index) => {
                  const signal = getSignal(row);
                  return (
                    <tr key={`${rowLabel(row)}-${index}`}>
                      <td>
                        <span className={styles.panelistName}>{rowLabel(row)}</span>
                      </td>
                      <td>{row.interviews}</td>
                      <td>{row.passes}</td>
                      <td>{row.clearedR2 ?? '—'}</td>
                      <td>{row.clearedTechEd ?? '—'}</td>
                      <td>{row.passRatePct.toFixed(1)}%</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontWeight: 600 }}>
                            {row.hitRatioPct !== null ? `${row.hitRatioPct.toFixed(1)}%` : '—'}
                          </span>
                          {row.hitRatioPct !== null && (
                            <div className={styles.progressTrack}>
                              <div
                                className={styles.progressBar}
                                style={{ width: `${Math.min(row.hitRatioPct, 100)}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </td>
                      <td>{row.selectedCount}</td>
                      <td>{row.rejectedCount}</td>
                      <td>{row.pendingCount}</td>
                      <td>
                        <span className={`${styles.statusPill} ${signal.className}`}>{signal.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

export default DashboardPage;
