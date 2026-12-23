/**
 * Dashboard (/dashboard): data source bar and upload, Group By / period filters, KPI cards, and the
 * three tabs (Panel Stats, Recruiter Stats, Pending Candidates). It owns the fetching and the
 * filter state; the tables only format what the API returns.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { ApiError, fetchCurrentWorkbook, fetchPending, fetchRecruiterStats, fetchStats, uploadWorkbook } from '../api/client';
import type {
  AggregatedRowResponse,
  CurrentWorkbookResponse,
  PendingCandidateResponse,
  RecruiterRowResponse,
  UploadResponse,
} from '../api/types';
import { CustomColumnModal, RatioGuideModal } from '../features/landing';
import type { CustomRatioColumn, CustomRatioScope } from '../utils/customRatio';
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

  // Ingestion source. 'file' (Excel upload) is the only working path today. 'api' is the hook for
  // Phase 4 API mode (Interview Ninja mailbox + Zoho + director API, docs/FUNCTIONAL_SPEC.md): the
  // toggle, source bar and error state are built so the live feed can be plugged in without UI
  // work. Selecting it changes only this bar for now; the data still comes from /api/stats.
  const [ingestionMode, setIngestionMode] = useState<'api' | 'file'>('file');
  // Health of that live feed: 'connected' | 'error' | 'syncing'. Dormant until API mode exists;
  // set only by the "Test error state" / "Retry connection" preview below.
  const [apiStatus, setApiStatus] = useState<'connected' | 'error' | 'syncing'>('connected');
  // File state
  const [uploadedFile, setUploadedFile] = useState<UploadedFileMeta | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  // Presentation only: the upload panel is disclosed on request rather than sitting
  // above the analysis permanently. Dragging a file anywhere on the page opens it too.
  const [showUpload, setShowUpload] = useState(false);

  // Sheet names the backend needs to locate the two tabs inside the workbook.
  // Defaults match the Interview Ninja export and the bundled sample workbook (sheets R1_R2, TechEd).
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
  // At most one of the two table dialogs is open: the read-only Ratio Guide, or the custom column
  // builder. Each links to the other, which swaps them rather than stacking two modals.
  const [openDialog, setOpenDialog] = useState<'guide' | 'customColumns' | null>(null);
  const closeDialog = useCallback(() => setOpenDialog(null), []);

  // Results grid, the Pending tab, or the Recruiters tab (docs/FUNCTIONAL_SPEC.md, Dashboard behaviour;
  // docs/PRD_RECRUITER_ANALYSIS.md).
  const [activeTab, setActiveTab] = useState<'results' | 'pending' | 'recruiters'>('results');
  const [pendingRows, setPendingRows] = useState<PendingCandidateResponse[] | null>(null);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [recruiterRows, setRecruiterRows] = useState<RecruiterRowResponse[] | null>(null);
  const [recruiterLoading, setRecruiterLoading] = useState(false);
  const [recruiterError, setRecruiterError] = useState<string | null>(null);

  // Custom ratio columns are kept per tab, not shared: the two tables expose different variables
  // (a panel row has Passes and PRMedian, a recruiter row has Candidates and ConversionRate), so a
  // formula written for one would evaluate to "—" on the other. The id counter is shared, which
  // keeps every column id unique across both lists.
  const [customColumns, setCustomColumns] = useState<CustomRatioColumn[]>([]);
  const [recruiterCustomColumns, setRecruiterCustomColumns] = useState<CustomRatioColumn[]>([]);
  const customColIdRef = useRef(0);

  const ratioGuideScope: CustomRatioScope = activeTab === 'recruiters' ? 'recruiter' : 'panel';
  const setColumnsForScope = ratioGuideScope === 'recruiter' ? setRecruiterCustomColumns : setCustomColumns;

  const handleAddCustomColumn = (column: Omit<CustomRatioColumn, 'id'>) => {
    customColIdRef.current += 1;
    const id = customColIdRef.current;
    setColumnsForScope((cols) => [...cols, { ...column, id }]);
  };

  const handleRemoveCustomColumn = (id: number) => {
    setColumnsForScope((cols) => cols.filter((c) => c.id !== id));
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
      .catch((err) => {
        // Nothing loaded is the normal empty state; a real outage surfaces on the next stats call.
        if (import.meta.env.DEV) console.warn('[Panelytics] Could not read the current workbook', err);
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

  // Dragging a workbook anywhere over the page opens the upload panel and arms the
  // dropzone, so the file never has to be aimed at a permanently visible target.
  const isFileDrag = (e: DragEvent<HTMLDivElement>) =>
    Array.from(e.dataTransfer.types ?? []).includes('Files');

  const handleWorkspaceDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    setIngestionMode('file');
    setShowUpload(true);
    setIsDragOver(true);
  };

  const handleWorkspaceDragLeave = (e: DragEvent<HTMLDivElement>) => {
    // Only when the pointer leaves the page, not when it crosses a child boundary.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  };

  const handleWorkspaceDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  // Arrow-key navigation across the view tabs, as the tablist role implies.
  // Must match the visual order of the tab rail below.
  const TAB_ORDER = ['results', 'recruiters', 'pending'] as const;
  const handleTabKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = TAB_ORDER.indexOf(activeTab);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (i + 1) % TAB_ORDER.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TAB_ORDER.length - 1;
    if (next === null) return;
    e.preventDefault();
    const id = TAB_ORDER[next];
    setActiveTab(id);
    document.getElementById(`tab-${id}`)?.focus();
  };

  // API mode preview: "Test error state" shows how the page degrades when the live feed is down
  // (falls back to Excel upload), and "Retry connection" restores it. Hooks for Phase 4 API mode.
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
    <div
      className={`${styles.dashboardPage} ${isDragOver ? styles.dashboardPageDragging : ''}`}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      <a className="skipLink" href="#analysis">Skip to analysis</a>

      {/* 1. Page header. Status is stated once, in the source bar below. */}
      <header className={styles.pageHeader}>
        <p className={styles.overline}>Wissen Panelytics</p>
        <h1 className={styles.pageTitle}>Panel analytics</h1>
        <p className={styles.pageSubtitle}>
          Pass rate, hit ratio and funnel drop-off for every interview panel,
          benchmarked against the median for the round.
        </p>
      </header>

      {/* 2. Data source: one line, replacing the former title badge, banner and notice. */}
      <section
        className={`${styles.sourceBar} ${apiStatus === 'error' ? styles.sourceBarError : ''}`}
        aria-label="Data source"
      >
        <div className={styles.sourceIdentity}>
          <span
            className={`${styles.sourceDot} ${apiStatus === 'error' ? styles.sourceDotError : ''}`}
            aria-hidden="true"
          />
          <span className={styles.sourceKind}>
            {ingestionMode === 'api' ? 'Live API' : 'Excel workbook'}
          </span>
          <span className={styles.sourceDetail}>
            {apiStatus === 'error' ? (
              'Not reachable. Upload a workbook to carry on.'
            ) : loadedWorkbook ? (
              <>
                {loadedWorkbook.filename}
                {loadedWorkbook.defaultWorkbook && <span className={styles.sampleTag}>sample</span>}
                <span className={styles.sourceSep} aria-hidden="true">·</span>
                <span data-numeric>{loadedWorkbook.rowCount.toLocaleString()}</span> rows
                {loadedWorkbook.earliestInterviewDate && loadedWorkbook.latestInterviewDate && (
                  <>
                    <span className={styles.sourceSep} aria-hidden="true">·</span>
                    <span data-numeric>{loadedWorkbook.earliestInterviewDate}</span>
                    <span className={styles.sourceTo}>to</span>
                    <span data-numeric>{loadedWorkbook.latestInterviewDate}</span>
                  </>
                )}
              </>
            ) : (
              'Nothing loaded yet.'
            )}
          </span>
        </div>

        <div className={styles.sourceActions}>
          {apiStatus === 'error' ? (
            <button type="button" className={styles.sourceAction} onClick={restoreApi}>
              Retry connection
            </button>
          ) : (
            <div className={styles.modeSwitcher} role="group" aria-label="Data ingestion source">
              <button
                type="button"
                aria-pressed={ingestionMode === 'api'}
                className={`${styles.modeBtn} ${ingestionMode === 'api' ? styles.modeBtnActive : ''}`}
                onClick={() => setIngestionMode('api')}
              >
                Live API
              </button>
              <button
                type="button"
                aria-pressed={ingestionMode === 'file'}
                className={`${styles.modeBtn} ${ingestionMode === 'file' ? styles.modeBtnActive : ''}`}
                onClick={() => setIngestionMode('file')}
              >
                Excel
              </button>
            </div>
          )}

          {ingestionMode === 'file' && (
            <button
              type="button"
              className={styles.sourceAction}
              aria-expanded={showUpload}
              aria-controls="upload-panel"
              onClick={() => setShowUpload((v) => !v)}
            >
              {showUpload ? 'Close' : loadedWorkbook ? 'Replace file' : 'Upload file'}
            </button>
          )}

          {ingestionMode === 'api' && apiStatus === 'connected' && (
            <button type="button" className={styles.sourceActionQuiet} onClick={triggerApiError}>
              Test error state
            </button>
          )}
        </div>
      </section>

      {/* 3. Upload. Disclosed on request, or by dragging a file anywhere onto the page. */}
      {ingestionMode === 'file' && showUpload && (
        <section className={styles.uploadSection} id="upload-panel" aria-label="Upload a workbook">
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
                aria-label="Choose an Excel workbook"
                onChange={handleFileInputChange}
              />
              <svg
                aria-hidden="true"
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
                Drop an .xlsx file here, or click to browse
              </p>
              <p className={styles.uploadTextSub}>
                Needs a sheet of R1 and R2 rounds. A TechEd sheet is optional.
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

      {/* 4. View tabs. The primary navigation of the workspace, so it sits above the
          filters that act on it and is the only underlined rail on the page. */}
      <div
        className={styles.tabRail}
        role="tablist"
        aria-label="Dashboard view"
        onKeyDown={handleTabKeyDown}
      >
        {([
          { id: 'results', label: 'Panel Stats', count: statsRows?.length ?? null },
          { id: 'recruiters', label: 'Recruiter Stats', count: recruiterRows?.length ?? null },
          { id: 'pending', label: 'Pending Candidates', count: pendingRows?.length ?? null },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls="analysis"
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={`${styles.tab} ${activeTab === tab.id ? styles.tabActive : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.count !== null && (
              <span className={styles.tabCount} data-numeric>{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* 5. Filters for the active tab. */}
      <section className={styles.filterBar} aria-label="Filters">
        {activeTab !== 'recruiters' && (
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel} id="group-by-label">Group by</span>
          <div className={styles.segmentedControl} role="group" aria-labelledby="group-by-label">
            {(Object.keys(GROUP_LABEL) as GroupByOption[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={groupBy === mode}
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
          <span className={styles.filterLabel} id="period-label">Period</span>
          <div className={styles.segmentedControl} role="group" aria-labelledby="period-label">
            {(Object.keys(PERIOD_KIND_LABEL) as PeriodKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={period.kind === kind}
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

      {/* 6. Summary figures for the active tab. One band divided by rules rather than
          four free-floating cards, so the lead metric can carry more weight. */}
      {activeTab === 'recruiters' ? (
        <RecruiterKpiCards rows={recruiterRows} period={period} includePending={includePending} />
      ) : (
        <section className={styles.statStrip} aria-label="Summary">
          <div className={`${styles.stat} ${styles.statLead}`}>
            <span className={styles.statLabel}>Interviews</span>
            <span className={styles.statValue} data-numeric>
              {statsRows ? totalInterviews.toLocaleString() : '—'}
            </span>
            <span className={styles.statMeta}>
              {statsRows ? periodLabel(period) : 'No workbook loaded'}
            </span>
          </div>

          <div className={styles.stat}>
            <span className={styles.statLabel}>Hit ratio</span>
            <span className={styles.statValue} data-numeric>
              {overallHitRatio !== null ? `${overallHitRatio.toFixed(1)}%` : '—'}
            </span>
            <span className={styles.statMeta}>
              {statsRows ? `${totalSelected.toLocaleString()} selected of ${totalResolved.toLocaleString()} resolved` : '—'}
            </span>
          </div>

          <div className={styles.stat}>
            <span className={styles.statLabel}>Pass rate</span>
            <span className={styles.statValue} data-numeric>
              {overallPassRate !== null ? `${overallPassRate.toFixed(1)}%` : '—'}
            </span>
            <span className={styles.statMeta}>
              {statsRows ? `${totalPasses.toLocaleString()} passed of ${totalInterviews.toLocaleString()}` : '—'}
            </span>
          </div>

          <div className={styles.stat}>
            <span className={styles.statLabel}>{GROUP_LABEL[groupBy]}s</span>
            <span className={styles.statValue} data-numeric>
              {statsRows ? statsRows.length.toLocaleString() : '—'}
            </span>
            <span className={styles.statMeta}>{statsRows ? 'In this period' : '—'}</span>
          </div>
        </section>
      )}

      {/* 7. The analysis itself: results grid, Pending tab, or Recruiters tab. */}
      <div id="analysis" role="tabpanel" aria-labelledby={`tab-${activeTab}`} tabIndex={-1}>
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
            customColumns={recruiterCustomColumns}
            onOpenRatioGuide={() => setOpenDialog('guide')}
            onOpenCustomColumns={() => setOpenDialog('customColumns')}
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
            onOpenRatioGuide={() => setOpenDialog('guide')}
            onOpenCustomColumns={() => setOpenDialog('customColumns')}
          />
        )}
      </div>

      <RatioGuideModal
        isOpen={openDialog === 'guide'}
        onClose={closeDialog}
        scope={ratioGuideScope}
        onOpenCustomColumns={() => setOpenDialog('customColumns')}
      />
      <CustomColumnModal
        isOpen={openDialog === 'customColumns'}
        onClose={closeDialog}
        scope={ratioGuideScope}
        customColumns={ratioGuideScope === 'recruiter' ? recruiterCustomColumns : customColumns}
        onAddCustomColumn={handleAddCustomColumn}
        onRemoveCustomColumn={handleRemoveCustomColumn}
        onOpenRatioGuide={() => setOpenDialog('guide')}
      />
    </div>
  );
}

export default DashboardPage;
