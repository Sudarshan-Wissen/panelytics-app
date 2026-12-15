import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ApiError, fetchCurrentWorkbook, fetchPending, fetchRecruiterStats, fetchStats, uploadWorkbook } from '../api/client';
import type {
  AggregatedRowResponse,
  CurrentWorkbookResponse,
  PendingCandidateResponse,
  RecruiterRowResponse,
  UploadResponse,
} from '../api/types';
import { RatioGuideModal } from '../features/landing';
import type { CustomRatioColumn } from '../utils/customRatio';
import {
  GROUP_DIMENSION,
  GROUP_LABEL,
  PERIOD_KIND_LABEL,
  defaultPeriod,
  periodLabel,
  periodToRange,
  recentQuarters,
  type GroupByOption,
  type PeriodKind,
  type PeriodSelection,
} from '../utils/dashboardShared';
import { PendingTable } from './PendingTable';
import { RecruiterGrid } from './RecruiterGrid';
import { RecruiterKpiCards } from './RecruiterKpiCards';
import { ResultsGrid } from './ResultsGrid';
import styles from './DashboardPage.module.css';

interface UploadedFileMeta {
  file: File;
  name: string;
  size: string;
  uploadedAt: string;
}

type IngestStatus = 'idle' | 'uploading' | 'success' | 'error';

export function DashboardPage() {
  const [groupBy, setGroupBy] = useState<GroupByOption>('panelist');
  const [period, setPeriod] = useState<PeriodSelection>(() => defaultPeriod());
  // docs/FUNCTIONAL_SPEC.md: pending candidates are excluded from Hit Ratio unless the user opts in.
  const [includePending, setIncludePending] = useState(false);

  // Data Ingestion Toggle state: 'api' | 'file'
  const [ingestionMode, setIngestionMode] = useState<'api' | 'file'>('file');
  // API Health status: 'connected' | 'error' | 'syncing'
  const [apiStatus, setApiStatus] = useState<'connected' | 'error' | 'syncing'>('connected');
  // File state
  const [uploadedFile, setUploadedFile] = useState<UploadedFileMeta | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Sheet names the backend needs to locate the two tabs inside the workbook.
  // Defaults match the sample workbook (Book 35.xlsx) used to exercise this locally.
  const [r1r2Sheet, setR1r2Sheet] = useState('R1_R2');
  const [techEdSheet, setTechEdSheet] = useState('TechEd');
  // TechEd source for this upload: the TechEd sheet (off) or Zoho Recruit (on).
  const [techedFromZoho, setTechedFromZoho] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<IngestStatus>('idle');
  const [ingestResult, setIngestResult] = useState<UploadResponse | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);
  // The workbook the backend is currently serving stats from (sample or a previous upload).
  const [loadedWorkbook, setLoadedWorkbook] = useState<CurrentWorkbookResponse | null>(null);

  // Live stats, populated from /api/stats once a workbook has been ingested successfully.
  const [statsRows, setStatsRows] = useState<AggregatedRowResponse[] | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [hasLiveData, setHasLiveData] = useState(false);
  const [statsRefreshToken, setStatsRefreshToken] = useState(0);
  const [isRatioGuideOpen, setIsRatioGuideOpen] = useState(false);

  // Results grid, the Pending tab, or the Recruiters tab (docs/FUNCTIONAL_SPEC.md, Dashboard behaviour;
  // docs/PRD_RECRUITER_ANALYSIS.md).
  const [activeTab, setActiveTab] = useState<'results' | 'pending' | 'recruiters'>('results');
  const [pendingRows, setPendingRows] = useState<PendingCandidateResponse[] | null>(null);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [recruiterRows, setRecruiterRows] = useState<RecruiterRowResponse[] | null>(null);
  const [recruiterLoading, setRecruiterLoading] = useState(false);
  const [recruiterError, setRecruiterError] = useState<string | null>(null);

  const [customColumns, setCustomColumns] = useState<CustomRatioColumn[]>([]);
  const customColIdRef = useRef(0);

  const handleAddCustomColumn = (column: Omit<CustomRatioColumn, 'id'>) => {
    customColIdRef.current += 1;
    setCustomColumns((cols) => [...cols, { ...column, id: customColIdRef.current }]);
  };

  const handleRemoveCustomColumn = (id: number) => {
    setCustomColumns((cols) => cols.filter((c) => c.id !== id));
  };

  // On arrival, pick up whatever workbook the backend already holds — the startup sample
  // (panelytics.ingestion.default-workbook) or an earlier upload — so the dashboard isn't empty.
  useEffect(() => {
    let cancelled = false;
    fetchCurrentWorkbook()
      .then((current) => {
        if (cancelled || !current) return;
        setLoadedWorkbook(current);
        if (current.earliestInterviewDate && current.latestInterviewDate) {
          setPeriod((p) => ({ ...p, kind: 'custom', from: current.earliestInterviewDate!, to: current.latestInterviewDate! }));
        }
        setHasLiveData(true);
      })
      .catch(() => {
        // Nothing loaded is the normal empty state; a real outage surfaces on the next stats call.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasLiveData) return;
    let cancelled = false;
    (async () => {
      setStatsLoading(true);
      setStatsError(null);
      try {
        const { from, to } = periodToRange(period);
        const rows = await fetchStats({ groupBy: GROUP_DIMENSION[groupBy], from, to, includePending });
        if (!cancelled) {
          setStatsRows(rows);
        }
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
  }, [groupBy, period, includePending, hasLiveData, statsRefreshToken]);

  useEffect(() => {
    if (!hasLiveData || activeTab !== 'pending') return;
    let cancelled = false;
    (async () => {
      setPendingLoading(true);
      setPendingError(null);
      try {
        const { from, to } = periodToRange(period);
        const rows = await fetchPending({ from, to });
        if (!cancelled) setPendingRows(rows);
      } catch (err) {
        if (!cancelled) {
          setPendingError(err instanceof ApiError ? err.message : 'Unexpected error while loading pending candidates.');
        }
      } finally {
        if (!cancelled) setPendingLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, period, hasLiveData, statsRefreshToken]);

  // Recruiters tab: fetched only while it's open, like the Pending tab; Include pending changes
  // the Conversion Rate, so it reloads on that too.
  useEffect(() => {
    if (!hasLiveData || activeTab !== 'recruiters') return;
    let cancelled = false;
    (async () => {
      setRecruiterLoading(true);
      setRecruiterError(null);
      try {
        const { from, to } = periodToRange(period);
        const rows = await fetchRecruiterStats({ from, to, includePending });
        if (!cancelled) setRecruiterRows(rows);
      } catch (err) {
        if (!cancelled) {
          setRecruiterError(err instanceof ApiError ? err.message : 'Unexpected error while loading recruiter stats.');
        }
      } finally {
        if (!cancelled) setRecruiterLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, period, includePending, hasLiveData, statsRefreshToken]);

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
      const result = await uploadWorkbook(uploadedFile.file, r1r2Sheet.trim(), techEdSheet, techedFromZoho);
      if (result.message.toLowerCase().startsWith('ingestion failed')) {
        setIngestStatus('error');
        setIngestError(result.message);
        return;
      }
      setIngestResult(result);
      setIngestStatus('success');
      setLoadedWorkbook({
        filename: uploadedFile.name,
        rowCount: result.rowsIngested,
        defaultWorkbook: false,
        earliestInterviewDate: result.earliestInterviewDate,
        latestInterviewDate: result.latestInterviewDate,
      });
      setHasLiveData(true);
      // Sample/historical workbooks rarely fall inside the last 30 days — widen the period to
      // the file's own date range on a fresh ingest so the upload doesn't appear to produce nothing.
      if (result.earliestInterviewDate && result.latestInterviewDate) {
        setPeriod((p) => ({ ...p, kind: 'custom', from: result.earliestInterviewDate!, to: result.latestInterviewDate! }));
      }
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
  // From totals, not an average of row ratios, so the card reads the same in every Group By view.
  const totalSelected = statsRows?.reduce((sum, row) => sum + row.selectedCount, 0) ?? 0;
  const totalResolved =
    statsRows?.reduce(
      (sum, row) => sum + row.selectedCount + row.rejectedCount + (includePending ? row.pendingCount : 0),
      0
    ) ?? 0;
  const overallHitRatio = statsRows && totalResolved > 0 ? (100 * totalSelected) / totalResolved : null;
  const overallPassRate = statsRows && totalInterviews > 0 ? (100 * totalPasses) / totalInterviews : null;
  const quarterOptions = recentQuarters(8);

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

          {!uploadedFile && loadedWorkbook && (
            <div className={`${styles.ingestStatus} ${styles.loadedWorkbookNotice}`} role="status">
              {loadedWorkbook.defaultWorkbook ? (
                <>
                  Showing <strong>sample data</strong> from {loadedWorkbook.filename} ({loadedWorkbook.rowCount} rows).
                  Upload your own workbook below to replace it.
                </>
              ) : (
                <>
                  Showing {loadedWorkbook.filename} ({loadedWorkbook.rowCount} rows). Upload another workbook to replace it.
                </>
              )}
            </div>
          )}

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
                <label className={styles.pendingToggle} htmlFor="teched-from-zoho">
                  <input
                    id="teched-from-zoho"
                    type="checkbox"
                    checked={techedFromZoho}
                    onChange={(e) => setTechedFromZoho(e.target.checked)}
                  />
                  Fetch TechEd from Zoho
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

      {/* 4. Key Performance Indicators Grid — recruiter cards on the Recruiters tab, panel cards otherwise */}
      {activeTab === 'recruiters' ? (
        <RecruiterKpiCards rows={recruiterRows} period={period} includePending={includePending} />
      ) : (
      <section className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>Total Interviews</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
              {statsRows ? periodLabel(period) : 'Upload a file to see live data'}
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>Overall Hit Ratio</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
      )}

      {/* 5. Filter & Group By Bar */}
      <section className={styles.filterBar}>
        {activeTab !== 'recruiters' && (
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
        )}

        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Time Period:</span>
          <div className={styles.segmentedControl}>
            {(Object.keys(PERIOD_KIND_LABEL) as PeriodKind[]).map((kind) => (
              <button
                key={kind}
                className={`${styles.segmentBtn} ${period.kind === kind ? styles.segmentBtnActive : ''}`}
                onClick={() => setPeriod((p) => ({ ...p, kind }))}
              >
                {PERIOD_KIND_LABEL[kind]}
              </button>
            ))}
          </div>
          {period.kind === 'month' && (
            <input
              id="period-month"
              type="month"
              className={styles.periodInput}
              value={period.month}
              onChange={(e) => e.target.value && setPeriod((p) => ({ ...p, month: e.target.value }))}
              aria-label="Month"
            />
          )}
          {period.kind === 'quarter' && (
            <select
              id="period-quarter"
              className={styles.periodInput}
              value={period.quarter}
              onChange={(e) => setPeriod((p) => ({ ...p, quarter: e.target.value }))}
              aria-label="Quarter"
            >
              {quarterOptions.map((q) => (
                <option key={q} value={q}>
                  {q.replace(/^(\d{4})-(Q\d)$/, '$2 $1')}
                </option>
              ))}
            </select>
          )}
          {period.kind === 'custom' && (
            <span className={styles.periodRange}>
              <input
                id="period-from"
                type="date"
                className={styles.periodInput}
                value={period.from}
                max={period.to || undefined}
                onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))}
                aria-label="From date"
              />
              <span aria-hidden="true">to</span>
              <input
                id="period-to"
                type="date"
                className={styles.periodInput}
                value={period.to}
                min={period.from || undefined}
                onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))}
                aria-label="To date"
              />
            </span>
          )}
        </div>

        <label className={styles.pendingToggle} htmlFor="include-pending">
          <input
            id="include-pending"
            type="checkbox"
            checked={includePending}
            onChange={(e) => setIncludePending(e.target.checked)}
          />
          {activeTab === 'recruiters' ? 'Include pending in Conversion Rate' : 'Include pending in Hit Ratio'}
        </label>
      </section>

      {/* 6. Results grid, the Pending tab, or the Recruiters tab */}
      <div className={`${styles.segmentedControl} ${styles.viewTabs}`} role="tablist" aria-label="Dashboard view">
        <button
          role="tab"
          aria-selected={activeTab === 'results'}
          className={`${styles.segmentBtn} ${activeTab === 'results' ? styles.segmentBtnActive : ''}`}
          onClick={() => setActiveTab('results')}
        >
          Results
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'pending'}
          className={`${styles.segmentBtn} ${activeTab === 'pending' ? styles.segmentBtnActive : ''}`}
          onClick={() => setActiveTab('pending')}
        >
          Pending candidates
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'recruiters'}
          className={`${styles.segmentBtn} ${activeTab === 'recruiters' ? styles.segmentBtnActive : ''}`}
          onClick={() => setActiveTab('recruiters')}
        >
          Recruiters
        </button>
      </div>

      {activeTab === 'pending' && (
        <PendingTable rows={pendingRows} loading={pendingLoading} error={pendingError} period={period} />
      )}

      {activeTab === 'recruiters' && (
        <RecruiterGrid
          rows={recruiterRows}
          loading={recruiterLoading}
          error={recruiterError}
          period={period}
          includePending={includePending}
        />
      )}

      {/* Panel Analytics Table — ag-Grid powered, see ResultsGrid.tsx */}
      {activeTab === 'results' && (
        <ResultsGrid
          statsRows={statsRows}
          statsLoading={statsLoading}
          statsError={statsError}
          groupBy={groupBy}
          period={period}
          includePending={includePending}
          customColumns={customColumns}
          onOpenRatioGuide={() => setIsRatioGuideOpen(true)}
        />
      )}

      <RatioGuideModal
        isOpen={isRatioGuideOpen}
        onClose={() => setIsRatioGuideOpen(false)}
        customColumns={customColumns}
        onAddCustomColumn={handleAddCustomColumn}
        onRemoveCustomColumn={handleRemoveCustomColumn}
      />
    </div>
  );
}

export default DashboardPage;
