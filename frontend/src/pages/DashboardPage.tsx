import { useState, type ChangeEvent, type DragEvent } from 'react';
import styles from './DashboardPage.module.css';

interface PanelStat {
  id: string;
  name: string;
  department: string;
  r1Interviews: number;
  r1Passes: number;
  r2Interviews: number;
  r2Passes: number;
  techEdPasses: number;
  hitRatio: number;
  status: 'optimal' | 'high' | 'strict';
}

const mockPanelStats: PanelStat[] = [
  {
    id: 'p1',
    name: 'Rahul Sharma',
    department: 'Core Java & Backend',
    r1Interviews: 42,
    r1Passes: 24,
    r2Interviews: 22,
    r2Passes: 16,
    techEdPasses: 14,
    hitRatio: 58.3,
    status: 'optimal',
  },
  {
    id: 'p2',
    name: 'Priya Nair',
    department: 'Fullstack & React',
    r1Interviews: 38,
    r1Passes: 29,
    r2Interviews: 26,
    r2Passes: 15,
    techEdPasses: 12,
    hitRatio: 41.3,
    status: 'high',
  },
  {
    id: 'p3',
    name: 'Ankit Mehta',
    department: 'Data Engineering',
    r1Interviews: 29,
    r1Passes: 11,
    r2Interviews: 10,
    r2Passes: 8,
    techEdPasses: 7,
    hitRatio: 63.6,
    status: 'strict',
  },
  {
    id: 'p4',
    name: 'Sneha Kulkarni',
    department: 'DevOps & Cloud',
    r1Interviews: 31,
    r1Passes: 18,
    r2Interviews: 17,
    r2Passes: 12,
    techEdPasses: 11,
    hitRatio: 61.1,
    status: 'optimal',
  },
  {
    id: 'p5',
    name: 'Vikram Joshi',
    department: 'QA & Automation',
    r1Interviews: 25,
    r1Passes: 19,
    r2Interviews: 18,
    r2Passes: 9,
    techEdPasses: 7,
    hitRatio: 36.8,
    status: 'high',
  },
];

interface UploadedFileMeta {
  name: string;
  size: string;
  uploadedAt: string;
}

export function DashboardPage() {
  const [groupBy, setGroupBy] = useState<'panelist' | 'skill' | 'round' | 'director'>('panelist');
  const [period, setPeriod] = useState<'30d' | '90d' | 'all'>('30d');

  // Data Ingestion Toggle state: 'api' | 'file'
  const [ingestionMode, setIngestionMode] = useState<'api' | 'file'>('api');
  // API Health status: 'connected' | 'error' | 'syncing'
  const [apiStatus, setApiStatus] = useState<'connected' | 'error' | 'syncing'>('connected');
  // File state
  const [uploadedFile, setUploadedFile] = useState<UploadedFileMeta | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const handleFileUpload = (file: File) => {
    setUploadedFile({
      name: file.name,
      size: `${(file.size / 1024).toFixed(1)} KB`,
      uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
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
            {uploadedFile && (
              <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 600 }}>
                ✓ File Active & Analyzed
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
                onClick={() => setUploadedFile(null)}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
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
          <div className={styles.kpiValue}>165</div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendPositive}>↑ +14%</span>
            <span className={styles.trendNeutral}>vs previous 30 days</span>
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
          <div className={styles.kpiValue}>52.2%</div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendPositive}>Optimal calibration</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>R1 Pass Rate</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            </div>
          </div>
          <div className={styles.kpiValue}>61.2%</div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendNeutral}>101 candidates passed</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiTitle}>Active Panelists</span>
            <div className={styles.kpiIconWrapper}>
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            </div>
          </div>
          <div className={styles.kpiValue}>28</div>
          <div className={styles.kpiFooter}>
            <span className={styles.trendNeutral}>Across 5 practice areas</span>
          </div>
        </div>
      </section>

      {/* 5. Filter & Group By Bar */}
      <section className={styles.filterBar}>
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Group By:</span>
          <div className={styles.segmentedControl}>
            {(['panelist', 'skill', 'round', 'director'] as const).map((mode) => (
              <button
                key={mode}
                className={`${styles.segmentBtn} ${groupBy === mode ? styles.segmentBtnActive : ''}`}
                onClick={() => setGroupBy(mode)}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Time Period:</span>
          <div className={styles.segmentedControl}>
            {(['30d', '90d', 'all'] as const).map((p) => (
              <button
                key={p}
                className={`${styles.segmentBtn} ${period === p ? styles.segmentBtnActive : ''}`}
                onClick={() => setPeriod(p)}
              >
                {p === '30d' ? 'Last 30 Days' : p === '90d' ? 'Last Quarter' : 'All Time'}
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
              Showing detailed round progression rates grouped by {groupBy}.
            </p>
          </div>
        </div>

        <div className={styles.tableWrapper}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Panelist / Group</th>
                <th>R1 Conducted</th>
                <th>R1 Passed</th>
                <th>R2 Conducted</th>
                <th>R2 Passed</th>
                <th>TechEd Passes</th>
                <th>Hit Ratio</th>
                <th>Calibration Status</th>
              </tr>
            </thead>
            <tbody>
              {mockPanelStats.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className={styles.panelistCell}>
                      <span className={styles.panelistName}>{item.name}</span>
                      <span className={styles.panelistDept}>{item.department}</span>
                    </div>
                  </td>
                  <td>{item.r1Interviews}</td>
                  <td>{item.r1Passes}</td>
                  <td>{item.r2Interviews}</td>
                  <td>{item.r2Passes}</td>
                  <td>{item.techEdPasses}</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 600 }}>{item.hitRatio}%</span>
                      <div className={styles.progressTrack}>
                        <div
                          className={styles.progressBar}
                          style={{ width: `${Math.min(item.hitRatio, 100)}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`${styles.statusPill} ${item.status === 'optimal'
                          ? styles.statusOptimal
                          : item.status === 'high'
                            ? styles.statusHigh
                            : styles.statusStrict
                        }`}
                    >
                      {item.status === 'optimal'
                        ? 'Well Calibrated'
                        : item.status === 'high'
                          ? 'High Pass Rate'
                          : 'Strict Filter'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default DashboardPage;
