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
import type { AggregatedRowResponse, InterviewDetailResponse, NextGateStatus } from '../api/types';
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

type SortDirection = 'asc' | 'desc';

/** Value behind one column, for one row, keyed the same way as the column's `sortKeyName` below. */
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

// ---------------------------------------------------------------------------------------------
// ag-Grid row shape: a flat union of "real" aggregated rows and synthetic "detail" rows spliced
// in directly after their parent when expanded. This is the standard Community-tier workaround
// for an expandable detail panel without Enterprise Master/Detail: ag-Grid Full Width Rows
// (isFullWidthRow + fullWidthCellRenderer below) render the synthetic rows spanning every column.
// ---------------------------------------------------------------------------------------------
interface DataGridRow {
  kind: 'data';
  rowKey: string;
  row: AggregatedRowResponse;
}

interface DetailGridRow {
  kind: 'detail';
  rowKey: string;
  parentRow: AggregatedRowResponse;
  details: RowDetailsState | undefined;
}

type GridRow = DataGridRow | DetailGridRow;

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

/** Narrow expander-arrow column — purely decorative, the whole row (see onRowClicked) toggles expansion. */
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

function LabelCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  return <span className={styles.panelistName}>{rowLabel(row)}</span>;
}

function DeviationCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  const deviation = deviationFromMean(row, contextOf(props).srMean);
  return (
    <div className={styles.deviationCell}>
      <span className={styles.deviationValue}>
        {deviation !== null ? `${deviation > 0 ? '+' : ''}${deviation.toFixed(1)}pp` : '—'}
      </span>
      <DeviationBar deviation={deviation} />
    </div>
  );
}

function HitRatioCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <span style={{ fontWeight: 600 }}>{row.hitRatioPct !== null ? `${row.hitRatioPct.toFixed(1)}%` : '—'}</span>
      {row.hitRatioPct !== null && (
        <div className={styles.progressTrack}>
          <div className={styles.progressBar} style={{ width: `${Math.min(row.hitRatioPct, 100)}%` }} />
        </div>
      )}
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

/** Full-width detail row — the row-expansion's nested interview list (VERDICT_TABLE_SPEC.md §2). */
function DetailFullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'detail') return null;
  const { parentRow: row, details } = props.data;
  return (
    <div className={gridStyles.detailFullWidth}>
      <div className={styles.detailInner}>
        <div className={styles.detailLabel}>
          <span>
            Interviews — {rowLabel(row)}
            {row.skill ? ` · ${row.skill}` : ''}
            {row.round ? ` · ${ROUND_LABEL[row.round] ?? row.round}` : ''}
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

interface SortableHeaderExtraParams {
  sortKeyName: string;
  activeSortKey: string | null;
  sortDir: SortDirection;
  onSort: (key: string) => void;
}

/** Custom header cell — reuses `.sortableHeader`/`.sortHeaderInner`/`.sortArrow`/`.sortArrowActive`
 *  verbatim so it looks identical to the old <th>-based SortableHeader, but drives our own
 *  single-column sort state instead of ag-Grid's native column sorting (see ResultsGrid's
 *  `handleSort` for why: it's the same toggle logic the table already had, just relocated). */
function SortableHeaderRenderer(props: CustomHeaderProps<GridRow> & SortableHeaderExtraParams) {
  const { displayName, sortKeyName, activeSortKey, sortDir, onSort } = props;
  const isActive = activeSortKey === sortKeyName;
  return (
    <div
      className={styles.sortableHeader}
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center' }}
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
  // Row-expansion (VERDICT_TABLE_SPEC.md §2): which rows are open, and the fetched interview
  // list per row, keyed the same way as the row's own key so it survives re-sorts within a page.
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [rowDetailsCache, setRowDetailsCache] = useState<Record<string, RowDetailsState>>({});
  const [verdictPopover, setVerdictPopover] = useState<VerdictPopoverState | null>(null);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [page, setPage] = useState(1);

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

  const loadRowDetails = useCallback(
    async (rowKey: string, row: AggregatedRowResponse) => {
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

  const sortedRows = useMemo(() => {
    if (!statsRows) return null;
    if (!sortKey) return statsRows;
    return [...statsRows].sort((a, b) =>
      compareSortValues(getSortValue(a, sortKey, srMean, customColumns), getSortValue(b, sortKey, srMean, customColumns), sortDir)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsRows, sortKey, sortDir, srMean, customColumns]);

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
  // rowData, including the synthetic full-width detail rows spliced in below, which would either
  // throw off the "Showing X–Y of N" count or (worse) split a detail row from its parent onto a
  // different grid page if the parent landed on a page boundary. Pre-slicing avoids both.
  const rowData = useMemo<GridRow[]>(() => {
    const out: GridRow[] = [];
    pagedRows.forEach((row, index) => {
      const rowKey = `${rowLabel(row)}-${row.skill ?? ''}-${row.round ?? ''}-${rangeStart + index}`;
      out.push({ kind: 'data', rowKey, row });
      if (expandedRowKeys.has(rowKey)) {
        out.push({ kind: 'detail', rowKey, parentRow: row, details: rowDetailsCache[rowKey] });
      }
    });
    return out;
  }, [pagedRows, rangeStart, expandedRowKeys, rowDetailsCache]);

  useEffect(() => {
    gridApiRef.current?.resetRowHeights();
  }, [rowData]);

  const getRowId = useCallback(
    (params: GetRowIdParams<GridRow>) => (params.data.kind === 'detail' ? `detail:${params.data.rowKey}` : `data:${params.data.rowKey}`),
    []
  );

  const isFullWidthRow = useCallback(
    (params: IsFullWidthRowParams<GridRow>) => params.rowNode.data?.kind === 'detail',
    []
  );

  const getRowHeight = useCallback((params: RowHeightParams<GridRow>) => {
    const data = params.data;
    if (!data || data.kind !== 'detail') return undefined;
    return estimateDetailRowHeight(data.details);
  }, []);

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
    const sortableHeader = (label: string, sortKeyName: string): Partial<ColDef<GridRow>> => ({
      headerName: label,
      headerComponent: SortableHeaderRenderer,
      headerComponentParams: {
        sortKeyName,
        activeSortKey: sortKey,
        sortDir,
        onSort: handleSort,
      } satisfies SortableHeaderExtraParams,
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
        colId: 'label',
        ...sortableHeader(GROUP_LABEL[groupBy], 'label'),
        minWidth: 180,
        cellRenderer: LabelCellRenderer,
      },
      {
        colId: 'round',
        ...sortableHeader('Round Taken', 'round'),
        minWidth: 140,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? roundTakenLabel(row) : '';
        },
      },
      {
        colId: 'interviews',
        ...sortableHeader('Interviews Taken', 'interviews'),
        minWidth: 150,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.interviews : '';
        },
      },
      {
        colId: 'skill',
        ...sortableHeader('Skill', 'skill'),
        minWidth: 150,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? (row.skill ?? 'All skills') : '';
        },
      },
      {
        colId: 'deviation',
        ...sortableHeader('Deviation from SR Mean', 'deviation'),
        minWidth: 190,
        cellRenderer: DeviationCellRenderer,
      },
      {
        colId: 'r1cleared',
        ...sortableHeader('R1 Cleared', 'r1cleared'),
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          return row.round === 'R1' ? row.passes : '—';
        },
      },
      {
        colId: 'r2cleared',
        ...sortableHeader('R2 Cleared', 'r2cleared'),
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? (row.clearedR2 ?? '—') : '';
        },
      },
      {
        colId: 'techedcleared',
        ...sortableHeader('TechEd Cleared', 'techedcleared'),
        minWidth: 140,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? (row.clearedTechEd ?? '—') : '';
        },
      },
      {
        colId: 'hitratio',
        ...sortableHeader('Hit Ratio', 'hitratio'),
        minWidth: 170,
        cellRenderer: HitRatioCellRenderer,
      },
      {
        colId: 'passrate',
        ...sortableHeader('Pass Rate', 'passrate'),
        minWidth: 120,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? `${row.passRatePct.toFixed(1)}%` : '';
        },
      },
      {
        colId: 'selectionrate',
        ...sortableHeader('Selection Rate', 'selectionrate'),
        minWidth: 140,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          const sr = selectionRatePct(row);
          return sr !== null ? `${sr.toFixed(1)}%` : '—';
        },
      },
      {
        colId: 'passes',
        ...sortableHeader('Passes', 'passes'),
        minWidth: 100,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.passes : '';
        },
      },
      {
        colId: 'selected',
        ...sortableHeader('Selected', 'selected'),
        minWidth: 100,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.selectedCount : '';
        },
      },
      {
        colId: 'rejected',
        ...sortableHeader('Rejected', 'rejected'),
        minWidth: 100,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.rejectedCount : '';
        },
      },
      {
        colId: 'pending',
        ...sortableHeader('Pending', 'pending'),
        minWidth: 100,
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.pendingCount : '';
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
  }, [groupBy, customColumns, sortKey, sortDir, handleSort, srMean]);

  return (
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
        <button className={styles.ratioGuideBtn} onClick={onOpenRatioGuide}>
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
          <div className={gridStyles.gridShell}>
            <AgGridReact<GridRow>
              theme={gridTheme}
              columnDefs={columnDefs}
              defaultColDef={defaultColDef}
              rowData={rowData}
              getRowId={getRowId}
              isFullWidthRow={isFullWidthRow}
              fullWidthCellRenderer={DetailFullWidthRenderer}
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
