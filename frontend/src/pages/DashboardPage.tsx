import { Fragment, useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, fetchRowDetails, fetchStats, uploadWorkbook } from '../api/client';
import type {
  AggregatedRowResponse,
  GroupDimension,
  InterviewDetailResponse,
  NextGateStatus,
  UploadResponse,
} from '../api/types';
import { RatioGuideModal } from '../features/landing';
import {
  evaluateFormula,
  formulaReferencesNullVar,
  type CustomRatioColumn,
  type CustomRatioVars,
} from '../utils/customRatio';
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
 * Passes / Interviews Taken — this panelist's own bar at this round.
 * Deliberately identical to `passRatePct` (§0 conflict 1, resolved in favor of the
 * design's definition over the old selectedCount/interviews one) — both columns and
 * both formula variables (PassRate/SelectionRate) stay, since a formula may reference
 * either name, but they will always show the same number.
 */
function selectionRatePct(row: AggregatedRowResponse): number | null {
  return row.passRatePct;
}

/** Maps a table row (plus the current SR Mean benchmark) onto the variable names custom formulas can reference. */
function rowToFormulaVars(row: AggregatedRowResponse, srMean: number | null): CustomRatioVars {
  return {
    Interviews: row.interviews,
    Passes: row.passes,
    Fails: row.interviews - row.passes,
    ClearedR2: row.clearedR2,
    ClearedTechEd: row.clearedTechEd,
    Selected: row.selectedCount,
    Rejected: row.rejectedCount,
    Pending: row.pendingCount,
    PassRate: row.passRatePct,
    DownstreamRejectRate: row.downstreamRejectRatePct,
    HitRatio: row.hitRatioPct,
    SelectionRate: selectionRatePct(row),
    SRMean: srMean,
  };
}

const ROUND_LABEL: Record<string, string> = { R1: 'R1', R2: 'R2', TECHED: 'TechEd' };

/** "R1" / "R2" / "TechEd" when Round is the active Group By, else the row spans all three combined. */
function roundTakenLabel(row: AggregatedRowResponse): string {
  return row.round ? (ROUND_LABEL[row.round] ?? row.round) : 'R1, R2, TechEd';
}

/** How far this row's Selection rate sits from the SR Mean benchmark, in percentage points. Signed: positive = above the mean. */
function deviationFromMean(row: AggregatedRowResponse, srMean: number | null): number | null {
  const selectionRate = selectionRatePct(row);
  return selectionRate === null || srMean === null ? null : selectionRate - srMean;
}

const MIN_SAMPLE_INTERVIEWS = 5; // below this, the band is withheld — badge reads "Low sample" regardless of score
const TARGET_SAMPLE_INTERVIEWS = 10; // sample-size confidence sub-score saturates here
const VERDICT_WEIGHTS = { hitRatio: 0.4, calibration: 0.25, downstreamSurvival: 0.25, sampleConfidence: 0.1 };

type VerdictBand = 'good' | 'ok' | 'bad' | 'insufficient';

/**
 * The four inputs behind the composite verdict score (VERDICT_TABLE_SPEC.md §3 / "Panel Verdict Table
 * Design" canvas), each rescaled to 0-100:
 *  - hitRatio: this row's own hitRatioPct — did round-level passes convert to a final select?
 *  - calibration: closeness of Selection % to the SR Mean, using *absolute* deviation — over- and
 *    under-selecting are both calibration problems, which is also why the Deviation bar colors by
 *    magnitude, not by sign.
 *  - downstreamSurvival: of this row's passes, how many cleared the immediately-next gate
 *    (R1→clearedR2, R2→clearedTechEd). TechEd has no next round, so the final-select count substitutes
 *    as the downstream event there — deliberately a different population from hitRatio everywhere else,
 *    so the two don't end up weighting one measurement twice.
 *  - sampleConfidence: a light thumb on the scale for interview volume — sample size is handled more
 *    decisively by the MIN_SAMPLE_INTERVIEWS gate below, not by this term alone.
 */
interface VerdictBreakdown {
  hitRatio: number | null;
  calibration: number | null;
  downstreamSurvival: number | null;
  sampleConfidence: number;
}

function getVerdictBreakdown(row: AggregatedRowResponse, srMean: number | null): VerdictBreakdown {
  const deviation = deviationFromMean(row, srMean);
  const calibration =
    deviation === null || srMean === null || srMean === 0
      ? null
      : Math.max(0, 100 - (Math.abs(deviation) / srMean) * 100);

  const clearedNext = row.round === 'R1' ? row.clearedR2 : row.round === 'R2' ? row.clearedTechEd : null;
  const downstreamNumerator = clearedNext ?? row.selectedCount;
  const downstreamSurvival = row.passes === 0 ? null : Math.min(100, (100 * downstreamNumerator) / row.passes);

  const sampleConfidence = Math.min(100, (row.interviews / TARGET_SAMPLE_INTERVIEWS) * 100);

  return { hitRatio: row.hitRatioPct, calibration, downstreamSurvival, sampleConfidence };
}

interface Verdict {
  label: string;
  band: VerdictBand;
  score: number | null;
  /** Score computed but withheld from the Good/OK/Bad band because the sample is thin. */
  provisional: boolean;
  breakdown: VerdictBreakdown;
}

/**
 * Composite = 0.40×HitRatio + 0.25×Calibration + 0.25×DownstreamSurvival + 0.10×SampleConfidence,
 * banded Bad (0-49) / OK (50-74) / Good (75-100). Below MIN_SAMPLE_INTERVIEWS the badge reads "Low
 * sample" regardless of score — a confident-looking band on 2-3 interviews would be more misleading
 * than useful — but the score still computes and is shown in the popover, marked provisional.
 * Replaces the earlier rule-based Efficiency bands per the "Panel Verdict Table Design" canvas.
 */
function getVerdict(row: AggregatedRowResponse, srMean: number | null): Verdict {
  const breakdown = getVerdictBreakdown(row, srMean);
  const { hitRatio, calibration, downstreamSurvival, sampleConfidence } = breakdown;
  const score =
    hitRatio === null || calibration === null || downstreamSurvival === null
      ? null
      : Math.round(
          VERDICT_WEIGHTS.hitRatio * hitRatio +
            VERDICT_WEIGHTS.calibration * calibration +
            VERDICT_WEIGHTS.downstreamSurvival * downstreamSurvival +
            VERDICT_WEIGHTS.sampleConfidence * sampleConfidence
        );

  if (row.interviews < MIN_SAMPLE_INTERVIEWS) {
    return { label: 'Low sample', band: 'insufficient', score, provisional: score !== null, breakdown };
  }
  if (score === null) {
    return { label: 'Insufficient data', band: 'insufficient', score: null, provisional: false, breakdown };
  }
  if (score >= 75) return { label: 'Good', band: 'good', score, provisional: false, breakdown };
  if (score >= 50) return { label: 'OK', band: 'ok', score, provisional: false, breakdown };
  return { label: 'Bad', band: 'bad', score, provisional: false, breakdown };
}

const BAND_PILL_CLASS: Record<VerdictBand, string> = {
  good: styles.signalGood,
  ok: styles.signalWatch,
  bad: styles.signalPoor,
  insufficient: styles.signalNeutral,
};

const BAND_RING_CLASS: Record<VerdictBand, string> = {
  good: styles.scoreRingGood,
  ok: styles.scoreRingOk,
  bad: styles.scoreRingBad,
  insufficient: styles.scoreRingNeutral,
};

const BAND_FILL_CLASS: Record<VerdictBand, string> = {
  good: styles.popBarFillGood,
  ok: styles.popBarFillOk,
  bad: styles.popBarFillBad,
  insufficient: styles.popBarFillNeutral,
};

function formatSubScore(value: number | null): string {
  return value === null ? '—' : value.toFixed(1);
}

/** Shape icons so a verdict is never read from color alone (--watch and --poor sit close in hue). */
function VerdictIcon({ band }: { band: VerdictBand }) {
  const common = {
    xmlns: 'http://www.w3.org/2000/svg',
    width: 12,
    height: 12,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (band === 'good') {
    return (
      <svg {...common} strokeWidth={2.5}>
        <polyline points="20 6 9 17 4 12" />
      </svg>
    );
  }
  if (band === 'ok') {
    return (
      <svg {...common} strokeWidth={2.5}>
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    );
  }
  if (band === 'bad') {
    return (
      <svg {...common} strokeWidth={2.2}>
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    );
  }
  return (
    <svg {...common} strokeWidth={2.2} strokeDasharray="3 2.5">
      <circle cx="12" cy="12" r="10" />
    </svg>
  );
}

/** Signed diverging mark (fixed ±40pt half-range) — a 0-100 fill would misstate a signed value, per VERDICT_TABLE_SPEC.md §7. */
function DeviationBar({ deviation }: { deviation: number | null }) {
  if (deviation === null) return null;
  const magnitudePct = Math.min(Math.abs(deviation) / 40, 1) * 50;
  const bandClass =
    Math.abs(deviation) > 20
      ? styles.deviationFillPoor
      : Math.abs(deviation) > 10
        ? styles.deviationFillWatch
        : styles.deviationFillGood;
  const fillStyle: CSSProperties =
    deviation >= 0 ? { left: '50%', width: `${magnitudePct}%` } : { right: '50%', width: `${magnitudePct}%` };
  return (
    <div className={styles.deviationTrack} aria-hidden="true">
      <div className={styles.deviationCenterLine} />
      <div className={`${styles.deviationFill} ${bandClass}`} style={fillStyle} />
    </div>
  );
}

function ThresholdBar({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <div>
      <div className={styles.thresholdTrack}>
        <div className={styles.thresholdSegBad} />
        <div className={styles.thresholdSegOk} />
        <div className={styles.thresholdSegGood} />
        <div className={styles.thresholdTick} style={{ left: '50%' }} />
        <div className={styles.thresholdTick} style={{ left: '75%' }} />
        <div className={styles.thresholdMarker} style={{ left: `${clamped}%` }} />
      </div>
      <div className={styles.thresholdLabels}>
        <span style={{ left: 0 }}>0</span>
        <span style={{ left: '50%', transform: 'translateX(-50%)' }}>50</span>
        <span style={{ left: '75%', transform: 'translateX(-50%)' }}>75</span>
        <span style={{ right: 0 }}>100</span>
      </div>
    </div>
  );
}

const VERDICT_BAR_ROWS: Array<[string, keyof VerdictBreakdown]> = [
  ['Hit Ratio (40%)', 'hitRatio'],
  ['Selection-% calibration (25%)', 'calibration'],
  ['Downstream: cleared next round (25%)', 'downstreamSurvival'],
  ['Sample size (10%)', 'sampleConfidence'],
];

interface VerdictPopoverState {
  rowKey: string;
  row: AggregatedRowResponse;
  verdict: Verdict;
  rect: DOMRect;
}

const VERDICT_POPOVER_WIDTH = 280;
const VERDICT_POPOVER_GAP = 8;
const VERDICT_POPOVER_EST_HEIGHT = 320; // rough height budget used only to decide open-above vs open-below

/**
 * Fixed-position placement for the portaled popover, computed from the trigger button's own
 * rect rather than CSS anchoring — the table's rounded corners rely on `overflow: hidden` on
 * `.tableContainer` (and `overflow-x: auto` on `.tableWrapper`), which would otherwise clip an
 * absolutely-positioned popover anchored inside it. Clamped to the viewport so it stays fully
 * on-screen on narrow windows too.
 */
function computeVerdictPopoverStyle(rect: DOMRect): CSSProperties {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const openBelow = rect.top < VERDICT_POPOVER_EST_HEIGHT + VERDICT_POPOVER_GAP;
  let left = rect.left + rect.width / 2 - VERDICT_POPOVER_WIDTH / 2;
  left = Math.max(VERDICT_POPOVER_GAP, Math.min(left, viewportWidth - VERDICT_POPOVER_WIDTH - VERDICT_POPOVER_GAP));
  return {
    position: 'fixed',
    left,
    width: VERDICT_POPOVER_WIDTH,
    ...(openBelow
      ? { top: rect.bottom + VERDICT_POPOVER_GAP }
      : { bottom: viewportHeight - rect.top + VERDICT_POPOVER_GAP }),
  };
}

/** The composite verdict's breakdown popover — VERDICT_TABLE_SPEC.md §3, matching the "Panel Verdict Table Design" canvas. */
function VerdictPopover({
  row,
  verdict,
  style,
}: {
  row: AggregatedRowResponse;
  verdict: Verdict;
  style: CSSProperties;
}) {
  const { band, score, label, provisional, breakdown } = verdict;
  return (
    <div
      className={styles.verdictPopover}
      style={style}
      role="dialog"
      aria-label="Verdict breakdown"
      onClick={(e) => e.stopPropagation()}
    >
      <div className={styles.verdictPopoverName}>{rowLabel(row)}</div>
      <div className={styles.verdictPopoverSub}>
        {row.skill ?? 'All skills'} &middot; {roundTakenLabel(row)} &middot; {row.interviews} interviews
      </div>
      <div className={styles.verdictPopoverScore}>
        <div className={`${styles.scoreRing} ${BAND_RING_CLASS[band]}`}>{score === null ? '—' : score}</div>
        <div>
          <div className={styles.verdictPopoverScoreLabel}>Composite verdict score</div>
          <div className={styles.verdictPopoverWord}>
            <VerdictIcon band={band} />
            {label}
          </div>
          {score === null && (
            <div className={styles.verdictPopoverNote}>No selections in this row — the ratios have no denominator</div>
          )}
          {provisional && (
            <div className={styles.verdictPopoverNote}>Under {MIN_SAMPLE_INTERVIEWS} interviews — score is provisional</div>
          )}
        </div>
      </div>
      {score !== null && (
        <>
          <div className={styles.verdictPopoverThreshold}>
            <div className={styles.popBarTop}>
              <span>Where this score falls</span>
              <span>{score} / 100</span>
            </div>
            <ThresholdBar score={score} />
          </div>
          <div className={styles.verdictPopoverBars}>
            {VERDICT_BAR_ROWS.map(([labelText, key]) => (
              <div className={styles.popBarRow} key={labelText}>
                <div className={styles.popBarTop}>
                  <span>{labelText}</span>
                  <span>{formatSubScore(breakdown[key])}</span>
                </div>
                <div className={styles.popBarTrack}>
                  <div
                    className={`${styles.popBarFill} ${BAND_FILL_CLASS[band]}`}
                    style={{ width: `${Math.max(0, Math.min(100, breakdown[key] ?? 0))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className={styles.verdictPopoverFooter}>
        Weighted sum of the four inputs above, rounded to the nearest whole point. Bad/OK/Good cutoffs sit at 50 and
        75{row.interviews < MIN_SAMPLE_INTERVIEWS ? `; rows under ${MIN_SAMPLE_INTERVIEWS} interviews are withheld regardless` : ''}.
      </div>
    </div>
  );
}

/** Which column the row-expansion's "cleared next" cell names, per this row's round (VERDICT_TABLE_SPEC.md §2). */
function nextGateColumnLabel(round: string | null): string {
  if (round === 'R1') return 'Cleared R2';
  if (round === 'R2') return 'Cleared TechEd';
  if (round === 'TECHED') return 'Offer';
  return 'Cleared next';
}

/**
 * NA = this panelist didn't select the candidate here, so there's no next gate — the "—" permanent-null
 * convention. PENDING = selected here, but the next round hasn't happened/been ingested yet — the "…"
 * pending convention. These read as different messages on purpose (VERDICT_TABLE_SPEC.md §2).
 */
function NextGateCell({ status, round }: { status: NextGateStatus; round: string }) {
  if (status === 'NA') {
    return (
      <span className={styles.nextGateNil} title="Not selected at this round — never advanced">
        —
      </span>
    );
  }
  if (status === 'PENDING') {
    return (
      <span className={styles.nextGatePending} title="Next round not yet recorded">
        …
      </span>
    );
  }
  const cleared = status === 'CLEARED';
  const label = cleared ? (round === 'TECHED' ? 'Offered' : 'Cleared') : round === 'TECHED' ? 'No offer' : 'Rejected';
  return (
    <span className={cleared ? styles.nextGateYes : styles.nextGateNo}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {cleared ? (
          <polyline points="20 6 9 17 4 12" />
        ) : (
          <>
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="18" y1="6" x2="6" y2="18" />
          </>
        )}
      </svg>
      {label}
    </span>
  );
}

function RowDetailsSkeleton() {
  return (
    <div className={styles.detailSkeleton} aria-hidden="true">
      <div className={styles.skelLine} style={{ width: '70%' }} />
      <div className={styles.skelLine} style={{ width: '55%' }} />
      <div className={styles.skelLine} style={{ width: '80%' }} />
    </div>
  );
}

interface RowDetailsState {
  status: 'loading' | 'success' | 'error';
  data?: InterviewDetailResponse[];
  error?: string;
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

type SortDirection = 'asc' | 'desc';

/** Value behind one column, for one row, keyed the same way as the <th>'s onSort key below. */
function getSortValue(
  row: AggregatedRowResponse,
  key: string,
  srMean: number | null,
  customColumns: CustomRatioColumn[]
): string | number | null {
  switch (key) {
    case 'label':
      return rowLabel(row);
    case 'round':
      return roundTakenLabel(row);
    case 'interviews':
      return row.interviews;
    case 'skill':
      return row.skill ?? 'All skills';
    case 'deviation':
      return deviationFromMean(row, srMean);
    case 'r1cleared':
      return row.round === 'R1' ? row.passes : null;
    case 'r2cleared':
      return row.clearedR2;
    case 'techedcleared':
      return row.clearedTechEd;
    case 'hitratio':
      return row.hitRatioPct;
    case 'passrate':
      return row.passRatePct;
    case 'selectionrate':
      return selectionRatePct(row);
    case 'passes':
      return row.passes;
    case 'selected':
      return row.selectedCount;
    case 'rejected':
      return row.rejectedCount;
    case 'pending':
      return row.pendingCount;
    case 'verdict':
      return getVerdict(row, srMean).score;
    default: {
      if (!key.startsWith('custom:')) return null;
      const col = customColumns.find((c) => `custom:${c.id}` === key);
      if (!col) return null;
      const vars = rowToFormulaVars(row, srMean);
      return formulaReferencesNullVar(col.formula, vars) ? null : evaluateFormula(col.formula, vars);
    }
  }
}

/** Nulls always sort last, regardless of direction — "unknown" isn't meaningfully high or low. */
function compareSortValues(a: string | number | null, b: string | number | null, dir: SortDirection): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const cmp = typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : (a as number) - (b as number);
  return dir === 'asc' ? cmp : -cmp;
}

/** Sortable <th> — click to sort ascending, click again to flip direction; shows the active arrow. */
function SortableHeader({
  label,
  sortKeyName,
  activeKey,
  direction,
  onSort,
}: {
  label: string;
  sortKeyName: string;
  activeKey: string | null;
  direction: SortDirection;
  onSort: (key: string) => void;
}) {
  const isActive = activeKey === sortKeyName;
  return (
    <th
      className={styles.sortableHeader}
      onClick={() => onSort(sortKeyName)}
      aria-sort={isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <span className={styles.sortHeaderInner}>
        {label}
        <span className={`${styles.sortArrow} ${isActive ? styles.sortArrowActive : ''}`}>
          {isActive ? (direction === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </span>
    </th>
  );
}

interface UploadedFileMeta {
  file: File;
  name: string;
  size: string;
  uploadedAt: string;
}

type IngestStatus = 'idle' | 'uploading' | 'success' | 'error';

const PAGE_SIZE = 20;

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
  const [page, setPage] = useState(1);
  const [isRatioGuideOpen, setIsRatioGuideOpen] = useState(false);

  // Row-expansion (VERDICT_TABLE_SPEC.md §2): which rows are open, and the fetched interview
  // list per row, keyed the same way as the <tr>'s React key so it survives re-sorts within a page.
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [rowDetailsCache, setRowDetailsCache] = useState<Record<string, RowDetailsState>>({});
  const [verdictPopover, setVerdictPopover] = useState<VerdictPopoverState | null>(null);

  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const [customColumns, setCustomColumns] = useState<CustomRatioColumn[]>([]);
  const customColIdRef = useRef(0);

  const handleAddCustomColumn = (column: Omit<CustomRatioColumn, 'id'>) => {
    customColIdRef.current += 1;
    setCustomColumns((cols) => [...cols, { ...column, id: customColIdRef.current }]);
  };

  const handleRemoveCustomColumn = (id: number) => {
    setCustomColumns((cols) => cols.filter((c) => c.id !== id));
  };

  // Verdict popover closes on any click outside it (the pill's own click handler stops
  // propagation, so this only ever fires for genuinely outside clicks), on Escape, or on
  // scroll/resize (its fixed position is computed once at open time, from the trigger's rect,
  // so it wouldn't track the trigger if the table or page scrolled while it stayed open).
  useEffect(() => {
    if (verdictPopover === null) return;
    const handleClose = () => setVerdictPopover(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('click', handleClose);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('resize', handleClose);
    return () => {
      document.removeEventListener('click', handleClose);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
    };
  }, [verdictPopover]);

  const loadRowDetails = async (rowKey: string, row: AggregatedRowResponse) => {
    setRowDetailsCache((prev) => ({ ...prev, [rowKey]: { status: 'loading' } }));
    try {
      const { from, to } = periodToRange(period);
      const data = await fetchRowDetails({ from, to, panelist: row.panelist, skill: row.skill, round: row.round });
      setRowDetailsCache((prev) => ({ ...prev, [rowKey]: { status: 'success', data } }));
    } catch (err) {
      setRowDetailsCache((prev) => ({
        ...prev,
        [rowKey]: {
          status: 'error',
          error: err instanceof ApiError ? err.message : 'Unexpected error while loading interview details.',
        },
      }));
    }
  };

  const toggleRowExpansion = (rowKey: string, row: AggregatedRowResponse) => {
    const opening = !expandedRowKeys.has(rowKey);
    setExpandedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
    if (opening && !rowDetailsCache[rowKey]) {
      void loadRowDetails(rowKey, row);
    }
  };

  useEffect(() => {
    if (!hasLiveData) return;
    let cancelled = false;
    (async () => {
      setStatsLoading(true);
      setStatsError(null);
      try {
        const { from, to } = periodToRange(period);
        const rows = await fetchStats({ groupBy: GROUP_DIMENSION[groupBy], from, to, includePending: true });
        if (!cancelled) {
          setStatsRows(rows);
          setPage(1);
          setExpandedRowKeys(new Set());
          setRowDetailsCache({});
          setVerdictPopover(null);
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
  // The benchmark each row's Selection Rate is compared against — weighted across
  // every interview in the current view (not just the current page), so paginating
  // doesn't shift the number a panelist is being measured against. Interview-weighted
  // mean, not a true median (VERDICT_TABLE_SPEC.md §4) — named accordingly.
  const srMean = statsRows ? weightedAverage(statsRows, selectionRatePct) : null;

  const sortedRows =
    statsRows && sortKey
      ? [...statsRows].sort((a, b) =>
          compareSortValues(
            getSortValue(a, sortKey, srMean, customColumns),
            getSortValue(b, sortKey, srMean, customColumns),
            sortDir
          )
        )
      : statsRows;

  const totalPages = sortedRows ? Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE)) : 1;
  const pagedRows = sortedRows ? sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : [];
  const rangeStart = sortedRows && sortedRows.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = sortedRows ? Math.min(page * PAGE_SIZE, sortedRows.length) : 0;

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
          <button className={styles.ratioGuideBtn} onClick={() => setIsRatioGuideOpen(true)}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8v.01" />
            </svg>
            Ratio Guide
          </button>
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
                  <th style={{ width: '2rem' }} aria-hidden="true"></th>
                  <SortableHeader
                    label={GROUP_LABEL[groupBy]}
                    sortKeyName="label"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader label="Round Taken" sortKeyName="round" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader
                    label="Interviews Taken"
                    sortKeyName="interviews"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader label="Skill" sortKeyName="skill" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader
                    label="Deviation from SR Mean"
                    sortKeyName="deviation"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader label="R1 Cleared" sortKeyName="r1cleared" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader label="R2 Cleared" sortKeyName="r2cleared" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader
                    label="TechEd Cleared"
                    sortKeyName="techedcleared"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader label="Hit Ratio" sortKeyName="hitratio" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader label="Pass Rate" sortKeyName="passrate" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader
                    label="Selection Rate"
                    sortKeyName="selectionrate"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader label="Passes" sortKeyName="passes" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader label="Selected" sortKeyName="selected" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader label="Rejected" sortKeyName="rejected" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  <SortableHeader label="Pending" sortKeyName="pending" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                  {customColumns.map((col) => (
                    <SortableHeader
                      key={col.id}
                      label={col.name}
                      sortKeyName={`custom:${col.id}`}
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={handleSort}
                    />
                  ))}
                  <SortableHeader label="Verdict" sortKeyName="verdict" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((row, index) => {
                  const rowKey = `${rowLabel(row)}-${row.skill ?? ''}-${row.round ?? ''}-${rangeStart + index}`;
                  const verdict = getVerdict(row, srMean);
                  const selectionRate = selectionRatePct(row);
                  const deviation = deviationFromMean(row, srMean);
                  const isExpanded = expandedRowKeys.has(rowKey);
                  const details = rowDetailsCache[rowKey];
                  const totalColumns = 17 + customColumns.length;
                  return (
                    <Fragment key={rowKey}>
                      <tr className={styles.dataRow} onClick={() => toggleRowExpansion(rowKey, row)}>
                        <td className={styles.expanderCell}>
                          <span className={`${styles.expander} ${isExpanded ? styles.expanderOpen : ''}`}>
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                          </span>
                        </td>
                        <td>
                          <span className={styles.panelistName}>{rowLabel(row)}</span>
                        </td>
                        <td>{roundTakenLabel(row)}</td>
                        <td>{row.interviews}</td>
                        <td>{row.skill ?? 'All skills'}</td>
                        <td>
                          <div className={styles.deviationCell}>
                            <span className={styles.deviationValue}>
                              {deviation !== null ? `${deviation > 0 ? '+' : ''}${deviation.toFixed(1)}pp` : '—'}
                            </span>
                            <DeviationBar deviation={deviation} />
                          </div>
                        </td>
                        <td>{row.round === 'R1' ? row.passes : '—'}</td>
                        <td>{row.clearedR2 ?? '—'}</td>
                        <td>{row.clearedTechEd ?? '—'}</td>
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
                        <td>{row.passRatePct.toFixed(1)}%</td>
                        <td>{selectionRate !== null ? `${selectionRate.toFixed(1)}%` : '—'}</td>
                        <td>{row.passes}</td>
                        <td>{row.selectedCount}</td>
                        <td>{row.rejectedCount}</td>
                        <td>{row.pendingCount}</td>
                        {customColumns.map((col) => {
                          const vars = rowToFormulaVars(row, srMean);
                          const value = formulaReferencesNullVar(col.formula, vars)
                            ? null
                            : evaluateFormula(col.formula, vars);
                          return (
                            <td key={col.id}>
                              {value !== null ? `${value.toFixed(col.decimals)}${col.suffix}` : '—'}
                            </td>
                          );
                        })}
                        <td>
                          <button
                            type="button"
                            className={`${styles.statusPill} ${styles.verdictPillButton} ${BAND_PILL_CLASS[verdict.band]}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setVerdictPopover((prev) => (prev?.rowKey === rowKey ? null : { rowKey, row, verdict, rect }));
                            }}
                          >
                            <VerdictIcon band={verdict.band} />
                            {verdict.label}
                            {verdict.score !== null && <span className={styles.verdictScore}>{verdict.score}</span>}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className={styles.detailRow}>
                          <td colSpan={totalColumns}>
                            <div className={styles.detailInner}>
                              <div className={styles.detailLabel}>
                                <span>
                                  Interviews — {rowLabel(row)}
                                  {row.skill ? ` · ${row.skill}` : ''}
                                  {row.round ? ` · ${ROUND_LABEL[row.round] ?? row.round}` : ''}
                                </span>
                                {details?.status === 'success' && (
                                  <span className={styles.detailLabelMore}>
                                    {details.data!.length} interviews &middot;{' '}
                                    {details.data!.filter((d) => d.outcome === 'PASS').length} selected
                                  </span>
                                )}
                              </div>
                              {details?.status === 'loading' && <RowDetailsSkeleton />}
                              {details?.status === 'error' && <p className={styles.detailError}>{details.error}</p>}
                              {details?.status === 'success' && details.data!.length === 0 && (
                                <p className={styles.detailEmpty}>
                                  No interviews found for this row in the selected period.
                                </p>
                              )}
                              {details?.status === 'success' && details.data!.length > 0 && (
                                <div className={styles.detailScroll}>
                                  <table className={styles.detailTable}>
                                    <thead>
                                      <tr>
                                        <th>Candidate</th>
                                        <th>Skill</th>
                                        <th>Round</th>
                                        <th>Interview date</th>
                                        <th>Outcome</th>
                                        <th>{nextGateColumnLabel(row.round)}</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {details.data!.map((iv, i) => (
                                        <tr key={`${iv.candidate}-${i}`}>
                                          <td>{iv.candidate}</td>
                                          <td>
                                            <span className={styles.skillMini}>{iv.skill}</span>
                                          </td>
                                          <td className={styles.mono}>{ROUND_LABEL[iv.round] ?? iv.round}</td>
                                          <td className={styles.mono}>{iv.interviewDate ?? '—'}</td>
                                          <td>
                                            <span className={iv.outcome === 'PASS' ? styles.outcomePass : styles.outcomeFail}>
                                              {iv.outcome === 'PASS' ? 'Pass' : 'Fail'}
                                            </span>
                                          </td>
                                          <td>
                                            <NextGateCell status={iv.nextGateStatus} round={iv.round} />
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {statsRows && statsRows.length > PAGE_SIZE && (
          <div className={styles.paginationBar}>
            <span className={styles.paginationSummary}>
              Showing {rangeStart}–{rangeEnd} of {statsRows.length}
            </span>
            <div className={styles.paginationControls}>
              <button
                className={styles.paginationBtn}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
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

      <RatioGuideModal
        isOpen={isRatioGuideOpen}
        onClose={() => setIsRatioGuideOpen(false)}
        customColumns={customColumns}
        onAddCustomColumn={handleAddCustomColumn}
        onRemoveCustomColumn={handleRemoveCustomColumn}
      />

      {verdictPopover &&
        createPortal(
          <VerdictPopover
            row={verdictPopover.row}
            verdict={verdictPopover.verdict}
            style={computeVerdictPopoverStyle(verdictPopover.rect)}
          />,
          document.body
        )}
    </div>
  );
}

export default DashboardPage;
