import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AgGridReact } from 'ag-grid-react';
import type { CustomCellRendererProps, CustomHeaderProps } from 'ag-grid-react';
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type GetRowIdParams,
  type GridApi,
  type GridReadyEvent,
  type IsFullWidthRowParams,
  type RowClickedEvent,
  type RowHeightParams,
} from 'ag-grid-community';
import { ApiError, fetchRowDetails } from '../api/client';
import type { AggregatedRowResponse, InterviewDetailResponse, NextGateStatus, RoundStats } from '../api/types';
import {
  evaluateFormula,
  formulaReferencesNullVar,
  type CustomRatioColumn,
  type CustomRatioVars,
} from '../utils/customRatio';
import { GROUP_LABEL, PERIOD_LABEL, periodToRange, weightedAverage, type GroupByOption, type PeriodOption } from '../utils/dashboardShared';
import styles from './DashboardPage.module.css';
import gridStyles from './ResultsGrid.module.css';

ModuleRegistry.registerModules([AllCommunityModule]);

/**
 * ag-Grid v33+ Theming API — maps this app's own design tokens (tokens.css) onto the grid's
 * chrome (frame, header bar, row borders/hover, fonts) so it reads as part of the existing dark
 * navy/orange Wissen UI rather than ag-Grid's stock Quartz look. Param values are plain CSS value
 * strings (including `var(...)` references), which the browser re-resolves live, so this theme
 * tracks the app's light/dark toggle (`[data-theme]` on the root) automatically without having to
 * recompute it in JS. Cell/header *content* is entirely our own cellRenderer/headerComponent
 * markup reusing DashboardPage.module.css classes verbatim — this theme only styles the grid's own
 * frame (see the CLAUDE-facing task notes for the parity gaps that remain in this chrome layer).
 */
const gridTheme = themeQuartz.withParams({
  accentColor: 'var(--brand-navy)',
  backgroundColor: 'var(--card)',
  foregroundColor: 'var(--foreground)',
  textColor: 'var(--foreground)',
  cellTextColor: 'var(--foreground)',
  chromeBackgroundColor: 'var(--muted)',
  headerBackgroundColor: 'var(--muted)',
  headerTextColor: 'var(--muted-foreground)',
  headerFontWeight: 600,
  headerFontSize: '0.775rem',
  fontFamily: 'var(--font-sans)',
  fontSize: '0.875rem',
  dataFontSize: '0.875rem',
  cellFontSize: '0.875rem',
  borderColor: 'var(--border)',
  wrapperBorder: false,
  wrapperBorderRadius: 0,
  borderRadius: 0,
  columnBorder: false,
  rowBorder: true,
  headerRowBorder: true,
  cellHorizontalPadding: '1.25rem',
  rowHeight: 54,
  headerHeight: 46,
  rowHoverColor: { ref: 'foregroundColor', mix: 0.02 },
  oddRowBackgroundColor: 'transparent',
  spacing: 8,
});

const PAGE_SIZE = 20;

/** Row-key/detail-header/popover text — falls back down the chain when Panelist isn't part of the active Group By. */
function rowLabel(row: AggregatedRowResponse): string {
  return row.name ?? row.email ?? row.skills[0] ?? 'Unassigned';
}

/**
 * Selected / Interviews Taken, as a percentage — how many of this row's interviews ultimately
 * resulted in a final SELECTED outcome. Also backs the Ratio Guide's `SelectionRate` formula
 * variable, `SRMean` (the interview-weighted benchmark below), and Verdict's calibration
 * sub-score, so all four stay consistent with what the Selection Rate column shows.
 */
function selectionRatePct(row: AggregatedRowResponse): number | null {
  return row.interviews === 0 ? null : (100 * row.selectedCount) / row.interviews;
}

/** Same idea as selectionRatePct, but for one round's own RoundStats (r1/r2/techEd) rather than the whole row. */
function roundSelectionRatePct(stats: RoundStats): number | null {
  return stats.interviews === 0 ? null : (100 * stats.selectedCount) / stats.interviews;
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

/** Every round this row's interviews actually span (AggregatedRowResponse.rounds) — "R1" when
 *  Round is the active Group By, "R1, TechEd" for a panelist who's only ever done those two, etc.
 *  Never the full "R1, R2, TechEd" unless this row genuinely touched all three. */
function roundTakenLabel(row: AggregatedRowResponse): string {
  if (row.rounds.length === 0) return '—';
  return row.rounds.map((r) => ROUND_LABEL[r] ?? r).join(', ');
}

const ROUND_ORDER = ['R1', 'R2', 'TECHED'];

/** row.rounds (AggregatedRowResponse), in pipeline order — 1-3 entries, only the rounds this row actually has data for. */
function orderedRounds(row: AggregatedRowResponse): string[] {
  return ROUND_ORDER.filter((r) => row.rounds.includes(r));
}

/** The RoundStats object matching one of row.rounds — see AggregatedRowResponse's r1/r2/techEd. */
function roundStatsFor(row: AggregatedRowResponse, round: string): RoundStats {
  if (round === 'R1') return row.r1;
  if (round === 'R2') return row.r2;
  return row.techEd;
}

/** How far this row's Selection Rate sits from the SR Mean benchmark, in percentage points. Signed: positive = above the mean. */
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
 *  - calibration: closeness of Selection Rate to the SR Mean, using *absolute* deviation — over- and
 *    under-selecting are both calibration problems.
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
  ['Selection Rate calibration (25%)', 'calibration'],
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
        {row.skills.length > 0 ? row.skills.join(', ') : 'All skills'} &middot; {roundTakenLabel(row)} &middot;{' '}
        {row.interviews} interviews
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

type SortDirection = 'asc' | 'desc';

/** Value behind one column, for one row, keyed the same way as the column's `sortKeyName` below. */
function getSortValue(
  row: AggregatedRowResponse,
  key: string,
  srMean: number | null,
  customColumns: CustomRatioColumn[]
): string | number | null {
  switch (key) {
    case 'name':
      return row.name;
    case 'skills':
      return row.skills.length > 0 ? row.skills.join(', ') : null;
    case 'round':
      return roundTakenLabel(row);
    case 'interviews':
      return row.interviews;
    case 'hitratio':
      return row.hitRatioPct;
    case 'selectionrate':
      return selectionRatePct(row);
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

// ---------------------------------------------------------------------------------------------
// ag-Grid row shape: a flat union of the "real" aggregated row and two full-width synthetic rows
// shown once it's expanded — a small per-round breakdown table (its own header: Round/Interview
// Taken/Selected/Rejected/Selection Rate, one line per round from r1/r2/techEd — data already on
// the row, no fetch needed) and the full interview-list detail table (fetched once, all rounds
// combined). This is the standard Community-tier workaround for an expandable panel without
// Enterprise Master/Detail: ag-Grid Full Width Rows (isFullWidthRow + fullWidthCellRenderer
// below) render both spanning every column, each with its own small internal <table>, rather
// than trying to force round-level data into the main row's own (mostly inapplicable) columns.
// ---------------------------------------------------------------------------------------------
interface DataGridRow {
  kind: 'data';
  rowKey: string;
  row: AggregatedRowResponse;
}

/** The per-round breakdown table — one row (not one per round; the whole mini-table is a single
 *  full-width grid row) under an expanded panelist row, sourced entirely from the Group By
 *  Panelist API response's r1/r2/techEd (AggregatedRowResponse) — no separate fetch. */
interface RoundBreakdownGridRow {
  kind: 'roundBreakdown';
  rowKey: string;
  parentRow: AggregatedRowResponse;
}

/** The full (all-rounds) interview list — fetched once, when the panelist row itself is expanded,
 *  from the row-expansion drill-down API, and always shown alongside the round breakdown table
 *  (not a further expansion step). */
interface DetailGridRow {
  kind: 'detail';
  rowKey: string;
  parentRow: AggregatedRowResponse;
  details: RowDetailsState | undefined;
}

type GridRow = DataGridRow | RoundBreakdownGridRow | DetailGridRow;

function dataRowOf(params: { data?: GridRow }): AggregatedRowResponse | null {
  return params.data && params.data.kind === 'data' ? params.data.row : null;
}

interface GridContext {
  expandedRowKeys: Set<string>;
  srMean: number | null;
  onVerdictClick: (rowKey: string, row: AggregatedRowResponse, verdict: Verdict, rect: DOMRect) => void;
}

function contextOf(params: { context?: unknown }): GridContext {
  return params.context as GridContext;
}

/** Narrow expander-arrow column — purely decorative, the whole row (see onRowClicked) toggles expansion.
 *  Only the main panelist ('data') row is expandable, so this renders nothing for any other row kind —
 *  that's what makes the round summary sub-rows read as non-expandable. */
function ExpanderCellRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'data') return null;
  const isExpanded = contextOf(props).expandedRowKeys.has(props.data.rowKey);
  return (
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
  );
}

function PanelistNameCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  return <span className={styles.panelistName}>{row.name ?? '—'}</span>;
}

/** Interviewer skills — a wrapped list of pills, since one row can span more than one (see AggregatedRowResponse.skills). */
function SkillsCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  if (row.skills.length === 0) return <span>—</span>;
  return (
    <div className={gridStyles.skillsCell}>
      {row.skills.map((skill) => (
        <span key={skill} className={gridStyles.skillTag}>
          {skill}
        </span>
      ))}
    </div>
  );
}

function VerdictCellRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'data') return null;
  const { row, rowKey } = props.data;
  const { srMean, onVerdictClick } = contextOf(props);
  const verdict = getVerdict(row, srMean);
  return (
    <button
      type="button"
      className={`${styles.statusPill} ${styles.verdictPillButton} ${BAND_PILL_CLASS[verdict.band]}`}
      onClick={(e) => {
        e.stopPropagation();
        onVerdictClick(rowKey, row, verdict, e.currentTarget.getBoundingClientRect());
      }}
    >
      <VerdictIcon band={verdict.band} />
      {verdict.label}
      {verdict.score !== null && <span className={styles.verdictScore}>{verdict.score}</span>}
    </button>
  );
}

/** Full-width round breakdown table — its own small header (Round / Interviews / Selected /
 *  Rejected / Selection Rate) with one line per round the panelist has data for, straight off
 *  AggregatedRowResponse's r1/r2/techEd (the Group By Panelist API response — no extra fetch).
 *  Deliberately a separate mini-table rather than reusing the main columns, since most of those
 *  (Panelist Email, Skills, Pending, Hit Ratio, Verdict) don't apply at a single-round level. */
function RoundBreakdownFullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'roundBreakdown') return null;
  const { parentRow: row } = props.data;
  const rounds = orderedRounds(row);
  return (
    <div className={gridStyles.detailFullWidth}>
      <div className={styles.detailInner}>
        <div className={styles.detailLabel}>
          <span className={styles.detailLabelParts}>
            <span className={styles.detailLabelKicker}>Round breakdown</span>
            <span className={styles.detailLabelName}>{rowLabel(row)}</span>
            {row.name && row.email && <span className={styles.detailLabelMeta}>{row.email}</span>}
          </span>
        </div>
        {rounds.length === 0 ? (
          <p className={styles.detailEmpty}>No round data for this row in the selected period.</p>
        ) : (
          <div className={gridStyles.roundBreakdownCard}>
            <table className={styles.detailTable}>
              <thead>
                <tr>
                  <th>Round</th>
                  <th>Interviews</th>
                  <th>Selected</th>
                  <th>Rejected</th>
                  <th>Selection Rate</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((round) => {
                  const stats = roundStatsFor(row, round);
                  const rate = roundSelectionRatePct(stats);
                  return (
                    <tr key={round}>
                      <td>
                      <span className={gridStyles.roundBreakdownRoundCell}>{ROUND_LABEL[round] ?? round}</span>
                    </td>
                      <td className={styles.mono}>{stats.interviews}</td>
                      <td className={styles.mono}>{stats.selectedCount}</td>
                      <td className={styles.mono}>{stats.rejectedCount}</td>
                      <td className={styles.mono}>{rate !== null ? `${rate.toFixed(1)}%` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/** Full-width detail row — the always-visible (once the panelist row is expanded) full interview
 *  list across every round, fetched once per panelist (VERDICT_TABLE_SPEC.md §2). */
function DetailFullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'detail') return null;
  const { parentRow: row, details } = props.data;
  return (
    <div className={gridStyles.detailFullWidth}>
      <div className={styles.detailInner}>
        <div className={styles.detailLabel}>
          <span className={styles.detailLabelParts}>
            <span className={styles.detailLabelKicker}>Interviews</span>
            <span className={styles.detailLabelName}>{rowLabel(row)}</span>
            {row.skills.length > 0 && <span className={styles.detailLabelMeta}>{row.skills.join(', ')}</span>}
            <span className={styles.detailLabelMeta}>{roundTakenLabel(row)}</span>
          </span>
          {details?.status === 'success' && (
            <span className={styles.detailLabelMore}>
              {details.data!.length} interviews &middot; {details.data!.filter((d) => d.outcome === 'PASS').length} selected
            </span>
          )}
        </div>
        {details?.status === 'loading' && <RowDetailsSkeleton />}
        {details?.status === 'error' && <p className={styles.detailError}>{details.error}</p>}
        {details?.status === 'success' && details.data!.length === 0 && (
          <p className={styles.detailEmpty}>No interviews found for this row in the selected period.</p>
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
    </div>
  );
}

/** Dispatches ag-Grid's single fullWidthCellRenderer prop to the right renderer per synthetic row kind. */
function FullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data) return null;
  if (props.data.kind === 'roundBreakdown') return <RoundBreakdownFullWidthRenderer {...props} />;
  if (props.data.kind === 'detail') return <DetailFullWidthRenderer {...props} />;
  return null;
}

/**
 * ag-Grid Community has no per-row content-measured auto-height for full-width rows (that's an
 * Enterprise/`domLayout='autoHeight'`-per-cell feature), so the detail row's height is estimated
 * from its known content shape instead of truly measured — a deliberate approximation, not pixel-
 * perfect, but reasonably tight and avoids either clipping content or leaving large dead space.
 * `.detailScroll` (DashboardPage.module.css) caps the interview table itself at 220px with its own
 * scrollbar, which keeps this estimate bounded even for a row with hundreds of interviews.
 */
function estimateDetailRowHeight(details: RowDetailsState | undefined): number {
  const CHROME = 64; // detailLabel row + detailInner vertical padding
  if (!details || details.status === 'loading') return CHROME + 50;
  if (details.status === 'error') return CHROME + 22;
  const count = details.data?.length ?? 0;
  if (count === 0) return CHROME + 22;
  const TABLE_HEADER = 30;
  const ROW_H = 33;
  return CHROME + Math.min(220, TABLE_HEADER + count * ROW_H) + 2;
}

/** Same idea as estimateDetailRowHeight, but for the round breakdown table — always 1-3 rows, no
 *  scrolling, so this is exact rather than an approximation. */
function estimateRoundBreakdownHeight(row: AggregatedRowResponse): number {
  const CHROME = 64;
  const roundCount = orderedRounds(row).length;
  if (roundCount === 0) return CHROME + 22;
  const TABLE_HEADER = 30;
  const ROW_H = 33;
  return CHROME + TABLE_HEADER + roundCount * ROW_H + 2;
}

interface SortableHeaderExtraParams {
  sortKeyName: string;
  activeSortKey: string | null;
  sortDir: SortDirection;
  onSort: (key: string) => void;
  /** Interview Taken/Pending/Selected/Rejected are plain counts — centering both the header and
   *  its data cell (see the `numericCell` cellClass below) reads as one aligned column of numbers
   *  instead of the ragged left edge a mix of text/number columns otherwise produces. */
  align?: 'left' | 'center';
}

/** Custom header cell — reuses `.sortableHeader`/`.sortHeaderInner`/`.sortArrow`/`.sortArrowActive`
 *  verbatim so it looks identical to the old <th>-based SortableHeader, but drives our own
 *  single-column sort state instead of ag-Grid's native column sorting (see ResultsGrid's
 *  `handleSort` for why: it's the same toggle logic the table already had, just relocated). */
function SortableHeaderRenderer(props: CustomHeaderProps<GridRow> & SortableHeaderExtraParams) {
  const { displayName, sortKeyName, activeSortKey, sortDir, onSort, align = 'left' } = props;
  const isActive = activeSortKey === sortKeyName;
  return (
    <div
      className={styles.sortableHeader}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: align === 'center' ? 'center' : 'flex-start',
      }}
      onClick={() => onSort(sortKeyName)}
      role="button"
      aria-sort={isActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <span className={`${styles.sortHeaderInner} ${gridStyles.headerLabelText}`}>
        {displayName}
        <span className={`${styles.sortArrow} ${isActive ? styles.sortArrowActive : ''}`}>
          {isActive ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </span>
    </div>
  );
}

const defaultColDef: ColDef<GridRow> = {
  resizable: false,
  sortable: false,
  suppressMovable: true,
  suppressHeaderMenuButton: true,
};

export interface ResultsGridProps {
  statsRows: AggregatedRowResponse[] | null;
  statsLoading: boolean;
  statsError: string | null;
  groupBy: GroupByOption;
  period: PeriodOption;
  customColumns: CustomRatioColumn[];
  onOpenRatioGuide: () => void;
}

export function ResultsGrid({
  statsRows,
  statsLoading,
  statsError,
  groupBy,
  period,
  customColumns,
  onOpenRatioGuide,
}: ResultsGridProps) {
  // Row-expansion (VERDICT_TABLE_SPEC.md §2): only the panelist row itself is expandable.
  // Expanding it reveals the round breakdown table (R1/R2/TechEd, straight off this row's own
  // r1/r2/techEd — no fetch) plus the full (all-rounds) interview list, fetched once from the
  // row-expansion drill-down API and cached by the panelist row's own key.
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [rowDetailsCache, setRowDetailsCache] = useState<Record<string, RowDetailsState>>({});
  const [verdictPopover, setVerdictPopover] = useState<VerdictPopoverState | null>(null);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');

  const gridApiRef = useRef<GridApi<GridRow> | null>(null);

  const handleSort = useCallback((key: string) => {
    setSortKey((prevKey) => {
      if (prevKey === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prevKey;
      }
      setSortDir('asc');
      return key;
    });
    setPage(1);
  }, []);

  // New data (new group-by/period/upload) resets paging and any expansion/popover state — mirrors
  // what the old fetch-success handler did inline. Sorting on its own does NOT clear expansion state.
  useEffect(() => {
    setPage(1);
    setExpandedRowKeys(new Set());
    setRowDetailsCache({});
    setVerdictPopover(null);
  }, [statsRows]);

  // Search narrows which rows are visible without touching statsRows/srMean itself (the benchmark
  // stays computed against the whole current view, not just the search results — see srMean
  // below) — deliberately kept separate from the reset above so the query survives a Group By
  // switch; only paging needs to snap back to page 1 when the result set changes size.
  useEffect(() => {
    setPage(1);
  }, [searchQuery]);

  const loadRowDetails = useCallback(
    async (rowKey: string, row: AggregatedRowResponse) => {
      setRowDetailsCache((prev) => ({ ...prev, [rowKey]: { status: 'loading' } }));
      try {
        const { from, to } = periodToRange(period);
        const data = await fetchRowDetails({
          from,
          to,
          panelist: row.email,
          interviewSets: row.interviewSets,
          round: row.round,
        });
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
    },
    [period]
  );

  // Plain function (not useCallback) — deliberately mirrors the original DashboardPage's
  // toggleRowExpansion, which read `expandedRowKeys`/`rowDetailsCache` straight from the render
  // closure rather than through a setState updater. Doing the "should I fetch?" check inside an
  // updater function risks a double-fetch under React 18/19 Strict Mode (dev builds invoke
  // updaters twice); reading current state directly here avoids that.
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

  const handleVerdictClick = useCallback(
    (rowKey: string, row: AggregatedRowResponse, verdict: Verdict, rect: DOMRect) => {
      setVerdictPopover((prev) => (prev?.rowKey === rowKey ? null : { rowKey, row, verdict, rect }));
    },
    []
  );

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

  // The benchmark each row's Selection Rate is compared against — weighted across every interview
  // in the current view (not just the current page), so paginating doesn't shift the number a
  // panelist is being measured against. Interview-weighted mean, not a true median
  // (VERDICT_TABLE_SPEC.md §4) — named accordingly.
  const srMean = statsRows ? weightedAverage(statsRows, selectionRatePct) : null;

  // Matches against every field a row could plausibly be searched by, regardless of which
  // dimension is currently grouped (name/email are null outside Group By Panelist, director null
  // outside Group By Director, etc.) — so the same search box works across all four Group By modes.
  const filteredRows = useMemo(() => {
    if (!statsRows) return null;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return statsRows;
    return statsRows.filter((row) => {
      const haystack = [row.name, row.email, row.director, roundTakenLabel(row), ...row.skills]
        .filter((v): v is string => Boolean(v))
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [statsRows, searchQuery]);

  const sortedRows = useMemo(() => {
    if (!filteredRows) return null;
    if (!sortKey) return filteredRows;
    return [...filteredRows].sort((a, b) =>
      compareSortValues(getSortValue(a, sortKey, srMean, customColumns), getSortValue(b, sortKey, srMean, customColumns), sortDir)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredRows, sortKey, sortDir, srMean, customColumns]);

  const totalPages = sortedRows ? Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE)) : 1;
  const rangeStart = sortedRows && sortedRows.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = sortedRows ? Math.min(page * PAGE_SIZE, sortedRows.length) : 0;
  const pagedRows = useMemo(
    () => (sortedRows ? sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : []),
    [sortedRows, page]
  );

  // Only the current page's rows (plus any of *those* that are expanded) ever reach the grid's
  // rowData — pagination stays entirely our own client-side slicing rather than ag-Grid's built-in
  // pagination feature. That's a deliberate choice: ag-Grid's pagination counts every row in
  // rowData, including the synthetic round-breakdown/detail rows spliced in below, which would
  // either throw off the "Showing X–Y of N" count or (worse) split a panelist's sub-rows onto a
  // different grid page if the parent landed on a page boundary. Pre-slicing avoids both.
  const rowData = useMemo<GridRow[]>(() => {
    const out: GridRow[] = [];
    pagedRows.forEach((row, index) => {
      const rowKey = `${rowLabel(row)}-${row.interviewSets.join(',')}-${row.round ?? ''}-${rangeStart + index}`;
      out.push({ kind: 'data', rowKey, row });
      if (expandedRowKeys.has(rowKey)) {
        out.push({ kind: 'roundBreakdown', rowKey: `${rowKey}::roundBreakdown`, parentRow: row });
        out.push({ kind: 'detail', rowKey: `${rowKey}::detail`, parentRow: row, details: rowDetailsCache[rowKey] });
      }
    });
    return out;
  }, [pagedRows, rangeStart, expandedRowKeys, rowDetailsCache]);

  useEffect(() => {
    gridApiRef.current?.resetRowHeights();
  }, [rowData]);

  const getRowId = useCallback((params: GetRowIdParams<GridRow>) => {
    const d = params.data;
    if (d.kind === 'roundBreakdown' || d.kind === 'detail') return d.rowKey;
    return `data:${d.rowKey}`;
  }, []);

  const isFullWidthRow = useCallback((params: IsFullWidthRowParams<GridRow>) => {
    const kind = params.rowNode.data?.kind;
    return kind === 'roundBreakdown' || kind === 'detail';
  }, []);

  const getRowHeight = useCallback((params: RowHeightParams<GridRow>) => {
    const data = params.data;
    if (!data) return undefined;
    if (data.kind === 'roundBreakdown') return estimateRoundBreakdownHeight(data.parentRow);
    if (data.kind === 'detail') return estimateDetailRowHeight(data.details);
    return undefined;
  }, []);

  // Only the main panelist ('data') row responds to a click — the round breakdown and detail
  // rows are full-width blocks with no row-level click behavior of their own.
  const onRowClicked = (event: RowClickedEvent<GridRow>) => {
    const data = event.data;
    if (!data || data.kind !== 'data') return;
    toggleRowExpansion(data.rowKey, data.row);
  };

  const onGridReady = useCallback((event: GridReadyEvent<GridRow>) => {
    gridApiRef.current = event.api;
  }, []);

  const context = useMemo<GridContext>(
    () => ({ expandedRowKeys, srMean, onVerdictClick: handleVerdictClick }),
    [expandedRowKeys, srMean, handleVerdictClick]
  );

  const columnDefs = useMemo<ColDef<GridRow>[]>(() => {
    const sortableHeader = (
      label: string,
      sortKeyName: string,
      align: 'left' | 'center' = 'left'
    ): Partial<ColDef<GridRow>> => ({
      headerName: label,
      headerComponent: SortableHeaderRenderer,
      headerComponentParams: {
        sortKeyName,
        activeSortKey: sortKey,
        sortDir,
        onSort: handleSort,
        align,
      } satisfies SortableHeaderExtraParams,
      ...(align === 'center' ? { cellClass: gridStyles.numericCell } : {}),
    });

    const cols: ColDef<GridRow>[] = [
      {
        colId: 'expander',
        headerName: '',
        width: 44,
        minWidth: 44,
        maxWidth: 44,
        cellClass: styles.expanderCell,
        // The grid theme's cellHorizontalPadding (1.25rem/20px each side) is fine for normal
        // columns but leaves only ~4px of content width in this 44px-wide column — not enough
        // for the 12px chevron icon, so the browser's overflow:hidden/text-overflow:ellipsis
        // (both set by the grid theme on every .ag-cell) rendered a "…" over the clipped icon.
        // Collapse the padding on both sides here so the icon has room to render without clipping.
        cellStyle: { paddingLeft: 4, paddingRight: 4 },
        cellRenderer: ExpanderCellRenderer,
      },
      {
        colId: 'name',
        ...sortableHeader('Panelist', 'name'),
        minWidth: 170,
        cellRenderer: PanelistNameCellRenderer,
      },
      {
        colId: 'skills',
        ...sortableHeader('Skills', 'skills'),
        minWidth: 200,
        cellRenderer: SkillsCellRenderer,
      },
      {
        colId: 'round',
        ...sortableHeader('Rounds', 'round', 'center'),
        width: 120,
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? roundTakenLabel(row) : '';
        },
      },
      {
        colId: 'interviews',
        ...sortableHeader('Interviews', 'interviews', 'center'),
        width: 120,
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.interviews : '';
        },
      },
      {
        colId: 'pending',
        ...sortableHeader('Pending', 'pending', 'center'),
        width: 120,
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.pendingCount : '';
        },
      },
      {
        colId: 'selected',
        ...sortableHeader('Selected', 'selected', 'center'),
        width: 120,
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.selectedCount : '';
        },
      },
      {
        colId: 'rejected',
        ...sortableHeader('Rejected', 'rejected', 'center'),
        width: 120,
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.rejectedCount : '';
        },
      },
      {
        colId: 'selectionrate',
        ...sortableHeader('Selection Rate', 'selectionrate', 'center'),
        width: 140,
        minWidth: 140,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          const rate = selectionRatePct(row);
          return rate !== null ? `${rate.toFixed(1)}%` : '—';
        },
      },
      {
        colId: 'hitratio',
        ...sortableHeader('Hit Ratio', 'hitratio', 'center'),
        width: 140,
        minWidth: 140,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          return row.hitRatioPct !== null ? `${row.hitRatioPct.toFixed(1)}%` : '—';
        },
      },
    ];

    for (const col of customColumns) {
      cols.push({
        colId: `custom:${col.id}`,
        ...sortableHeader(col.name, `custom:${col.id}`),
        minWidth: 150,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          const vars = rowToFormulaVars(row, srMean);
          if (formulaReferencesNullVar(col.formula, vars)) return '—';
          const value = evaluateFormula(col.formula, vars);
          return value !== null ? `${value.toFixed(col.decimals)}${col.suffix}` : '—';
        },
      });
    }

    cols.push({
      colId: 'verdict',
      ...sortableHeader('Verdict', 'verdict'),
      minWidth: 170,
      cellRenderer: VerdictCellRenderer,
    });

    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customColumns, sortKey, sortDir, handleSort, srMean]);

  return (
    <section className={styles.tableContainer}>
      <div className={styles.tableHeader}>
        <div>
          <h2 className={styles.tableTitle}>Interviewer Hit Ratio & Calibration</h2>
          <p className={styles.tableSubtitle}>
            {statsRows
              ? searchQuery.trim()
                ? `Showing ${filteredRows?.length ?? 0} of ${statsRows.length} ${GROUP_LABEL[groupBy].toLowerCase()}${statsRows.length === 1 ? '' : 's'} matching "${searchQuery.trim()}".`
                : `Showing ${statsRows.length} ${GROUP_LABEL[groupBy].toLowerCase()}${statsRows.length === 1 ? '' : 's'}, grouped by ${GROUP_LABEL[groupBy].toLowerCase()}, ${PERIOD_LABEL[period].toLowerCase()}.`
              : 'Upload an Excel workbook above and ingest it to see real analytics here.'}
          </p>
        </div>
        <div className={styles.tableHeaderActions}>
          {statsRows && statsRows.length > 0 && (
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
                type="text"
                className={styles.searchInput}
                placeholder="Search panelist, skill, director…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search results table"
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.searchClearBtn}
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          )}
          <button className={styles.ratioGuideBtn} onClick={onOpenRatioGuide}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8v.01" />
            </svg>
            Ratio Guide
          </button>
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
        {!statsLoading && !statsError && statsRows && statsRows.length > 0 && filteredRows && filteredRows.length === 0 && (
          <p className={styles.tableEmptyState}>
            No rows match "{searchQuery.trim()}".{' '}
            <button type="button" className={styles.searchClearInline} onClick={() => setSearchQuery('')}>
              Clear search
            </button>
          </p>
        )}
        {!statsLoading && !statsError && filteredRows && filteredRows.length > 0 && (
          <div className={gridStyles.gridShell}>
            <AgGridReact<GridRow>
              theme={gridTheme}
              columnDefs={columnDefs}
              defaultColDef={defaultColDef}
              rowData={rowData}
              getRowId={getRowId}
              isFullWidthRow={isFullWidthRow}
              fullWidthCellRenderer={FullWidthRenderer}
              getRowHeight={getRowHeight}
              domLayout="autoHeight"
              suppressCellFocus
              suppressMovableColumns
              animateRows={false}
              onRowClicked={onRowClicked}
              onGridReady={onGridReady}
              context={context}
            />
          </div>
        )}
      </div>

      {filteredRows && filteredRows.length > PAGE_SIZE && (
        <div className={styles.paginationBar}>
          <span className={styles.paginationSummary}>
            Showing {rangeStart}–{rangeEnd} of {filteredRows.length}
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

      {verdictPopover &&
        createPortal(
          <VerdictPopover
            row={verdictPopover.row}
            verdict={verdictPopover.verdict}
            style={computeVerdictPopoverStyle(verdictPopover.rect)}
          />,
          document.body
        )}
    </section>
  );
}

export default ResultsGrid;
