/**
 * Panel Stats table (ag-Grid): columns and row expansion per Group By view, sort, search,
 * pagination, the Panel Score popover and custom ratio columns. It computes no metric: Pass Rate,
 * PRMedian, Deviation, Hit Ratio and the Panel Score arrive from /api/stats. Also exports the grid
 * theme and helpers RecruiterGrid and PendingTable reuse.
 */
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
import { ApiError, fetchRowDetails, fetchStats } from '../api/client';
import type {
  AggregatedRowResponse,
  GroupDimension,
  InterviewDetailResponse,
  NextGateStatus,
  RoundStats,
  ScoreStatus,
} from '../api/types';
import {
  evaluateFormula,
  formulaReferencesNullVar,
  type CustomRatioColumn,
  type CustomRatioVars,
} from '../utils/customRatio';
import { PANEL_COLUMN_INFO as INFO } from '../utils/columnInfo';
import { GROUP_LABEL, periodLabel, periodToRange, type GroupByOption, type PeriodSelection } from '../utils/dashboardShared';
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
export const gridTheme = themeQuartz.withParams({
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
  cellHorizontalPadding: '1rem',
  rowHeight: 48,
  headerHeight: 40,
  rowHoverColor: 'var(--surface-hover)',
  selectedRowBackgroundColor: 'var(--brand-navy-soft)',
  oddRowBackgroundColor: 'transparent',
  spacing: 8,
});

const PAGE_SIZE = 20;

/** Table title per Group By view — each answers a different question (docs/FUNCTIONAL_SPEC.md). */
const VIEW_TITLE: Record<GroupByOption, string> = {
  panelist: 'Panel Pass Rate & Calibration',
  skill: 'Panel Capacity by Skill',
  round: 'Pass Funnel by Round',
  director: 'Director Rollup',
};

/** Row-key/detail-header/popover text — falls back down the chain when Panelist isn't part of the active Group By. */
function rowLabel(row: AggregatedRowResponse): string {
  return row.name ?? row.email ?? row.skills[0] ?? 'Unassigned';
}

/** What a row *is* in each Group By view — the label in its first column and in expansion headers. */
function groupRowLabel(row: AggregatedRowResponse, groupBy: GroupByOption): string {
  if (groupBy === 'skill') return row.skills.join(', ') || 'Unspecified';
  if (groupBy === 'round') return row.round ? (ROUND_LABEL[row.round] ?? row.round) : '—';
  if (groupBy === 'director') return row.director ?? 'Unassigned';
  return rowLabel(row);
}

/** "Java 4 · Python 2" — distinct panels per skill, most panels first (Group By Director). */
function panelsBySkillLabel(row: AggregatedRowResponse): string {
  return Object.entries(row.panelsBySkill)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([skill, count]) => `${skill} ${count}`)
    .join(' · ');
}

function interviewsPerPanel(row: AggregatedRowResponse): number | null {
  return row.panelCount === 0 ? null : row.interviews / row.panelCount;
}

function pct(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

/** Maps a table row onto the variable names custom formulas can reference (see RatioGuideModal / customRatio.ts). */
function rowToFormulaVars(row: AggregatedRowResponse): CustomRatioVars {
  return {
    Interviews: row.interviews,
    Passes: row.passes,
    Rejects: row.interviews - row.passes,
    ClearedR2: row.clearedR2,
    ClearedTechEd: row.clearedTechEd,
    Selected: row.selectedCount,
    Rejected: row.rejectedCount,
    Pending: row.pendingCount,
    PassRate: row.passRatePct,
    PRMedian: row.prMedianPct,
    Deviation: row.deviationPp,
    DownstreamRejectRate: row.downstreamRejectRatePct,
    HitRatio: row.hitRatioPct,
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

/**
 * The three round PRMedians every Deviation on this table is measured against. They are a property
 * of the round, not of a row, so the same three values sit on every row of the response — read the
 * first row that carries each one. Null when no panelist had enough interviews in that round.
 */
function roundBenchmarks(rows: AggregatedRowResponse[] | null): Array<[string, number]> {
  if (!rows || rows.length === 0) return [];
  const out: Array<[string, number]> = [];
  for (const round of ROUND_ORDER) {
    const median = rows.map((r) => roundStatsFor(r, round).prMedianPct).find((m) => m !== null && m !== undefined);
    if (median !== null && median !== undefined) out.push([ROUND_LABEL[round] ?? round, median]);
  }
  return out;
}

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

const MIN_SAMPLE_INTERVIEWS = 5; // mirrors PassRateBenchmark.MIN_SAMPLE_INTERVIEWS on the backend — popover copy only

/**
 * The Panel Score, straight from the API (docs/FUNCTIONAL_SPEC.md, Panel Score) — scored
 * server-side by VerdictScorer so the grid, a future report and the tests all share one
 * definition. This file only formats it.
 *
 * Product decision (16 Dec 2026): the score is reported as a number out of 100 and is never turned
 * into a Good/OK/Bad label, nor into a green/amber/red mark, which would be the same label by
 * another route. `status` describes the *data* behind the score, not the panel.
 */
interface VerdictBreakdown {
  hitRatio: number | null;
  calibration: number | null;
  downstreamSurvival: number | null;
  sampleConfidence: number;
}

interface PanelScore {
  score: number | null;
  status: ScoreStatus;
  /** Score computed, but from fewer than MIN_SAMPLE_INTERVIEWS interviews. */
  provisional: boolean;
  breakdown: VerdictBreakdown;
}

function getPanelScore(row: AggregatedRowResponse): PanelScore {
  const v = row.verdict;
  return {
    score: v.score,
    status: v.status,
    provisional: v.provisional,
    breakdown: {
      hitRatio: v.hitRatio,
      calibration: v.calibration,
      downstreamSurvival: v.downstream,
      sampleConfidence: v.sample,
    },
  };
}

/** The short note that sits next to the number when the data behind it is thin or missing. */
function scoreQualifier(panelScore: PanelScore): string | null {
  if (panelScore.score === null) return null;
  return panelScore.provisional || panelScore.status === 'LOW_SAMPLE' ? 'low sample' : null;
}

function formatSubScore(value: number | null): string {
  return value === null ? '—' : value.toFixed(1);
}

/**
 * Where a 0-100 value sits on the breakdown card's scale. This is the only place a Panel Score
 * number turns into a colour, and it is deliberately confined to the popover: the grid cell stays
 * neutral so the table never labels a panel at a glance (see the note in DashboardPage.module.css).
 * Each input is coloured by its own value, so the card shows which one is dragging the score.
 */
type Tone = 'good' | 'ok' | 'bad' | 'none';

function toneOf(value: number | null): Tone {
  if (value === null) return 'none';
  if (value >= 75) return 'good';
  if (value >= 50) return 'ok';
  return 'bad';
}

const RING_CLASS: Record<Tone, string> = {
  good: styles.scoreRingGood,
  ok: styles.scoreRingOk,
  bad: styles.scoreRingBad,
  none: styles.scoreRingNeutral,
};

const BAR_CLASS: Record<Tone, string> = {
  good: styles.popBarFillGood,
  ok: styles.popBarFillOk,
  bad: styles.popBarFillBad,
  none: styles.popBarFillNeutral,
};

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

/** label, full description for the hover, breakdown key. Labels are kept short enough to stay on
 *  one line in the 280px popover; the full wording lives in the title and in the Ratio Guide. */
const VERDICT_BAR_ROWS: Array<[string, string, keyof VerdictBreakdown]> = [
  ['Hit Ratio (40%)', 'Of the candidates this row passed, the share finally selected', 'hitRatio'],
  [
    'PRMedian Calibration (25%)',
    'How close this row\u2019s Pass Rate is to its PRMedian: max(0, 100 \u2212 |Deviation| \u00f7 PRMedian \u00d7 100)',
    'calibration',
  ],
  ['Cleared next round (25%)', 'Of this row\u2019s passes, the share that cleared the very next gate', 'downstreamSurvival'],
  ['Sample size (10%)', 'Interviews \u00f7 10, capped at 100 \u2014 full marks at 10 interviews', 'sampleConfidence'],
];


/**
 * A plain-language reading of one row, built from its Deviation, Hit Ratio and cleared-next-round
 * figures. Deliberately drawn from those three and never from the Panel Score itself: they are
 * plain arithmetic over this row's own interviews, whereas the composite's weights have never been
 * checked against hiring outcomes (docs/FUNCTIONAL_SPEC.md, Panel Score).
 *
 * Every sentence is an observation about the numbers, not a verdict on the person running the
 * panel, and the closing line asks for a conversation rather than an action. Keep it that way —
 * and keep it free of pronouns for the panelist, since a name does not tell you anyone's pronouns.
 */
function panelReading(row: AggregatedRowResponse, breakdown: VerdictBreakdown): string[] {
  const dev = row.deviationPp;
  const hit = breakdown.hitRatio;
  const next = breakdown.downstreamSurvival;
  const out: string[] = [];

  // 1. How the bar compares with peers in the same round.
  const calibration =
    dev === null
      ? null
      : dev <= -20
        ? 'strict'
        : dev <= -5
          ? 'slightly strict'
          : dev < 5
            ? 'in line'
            : dev < 20
              ? 'slightly generous'
              : 'generous';
  if (calibration === 'in line') {
    out.push('This panel passes at about the same rate as its peers in this round.');
  } else if (calibration !== null) {
    const more = calibration.endsWith('generous') ? 'more' : 'fewer';
    const qualifier = calibration.startsWith('slightly') ? 'slightly ' : 'far ';
    out.push(`This panel passes ${qualifier}${more} candidates than its peers in this round.`);
  }

  // 2. Whether the candidates it passes hold up afterwards.
  if (hit === null) {
    out.push(
      row.passes === 0
        ? 'It has not passed anyone in this period, so there is nothing to say about how its passes hold up.'
        : `The ${row.pendingCount} candidate${row.pendingCount === 1 ? '' : 's'} it passed ${row.pendingCount === 1 ? 'has' : 'have'} no final outcome yet, so there is nothing to say about how the passes hold up.`
    );
  } else if (hit >= 65) {
    out.push(`Most of the candidates it passes are selected in the end (${hit.toFixed(0)}%).`);
  } else if (hit >= 40) {
    out.push(`About half of the candidates it passes are selected in the end (${hit.toFixed(0)}%).`);
  } else {
    out.push(`Few of the candidates it passes are selected in the end (${hit.toFixed(0)}%).`);
  }

  // 3. Where they are lost, when the next gate and the final outcome disagree.
  if (hit !== null && next !== null) {
    if (next - hit >= 25) {
      out.push('They mostly clear the next round, so they are being lost later in the process.');
    } else if (hit - next >= 25) {
      out.push('The next round is where most of them are lost.');
    }
  }

  // 4. What, if anything, is worth raising.
  const weak = hit !== null && hit < 40;
  const holdsUp = hit !== null && hit >= 65;
  const off = calibration === 'strict' || calibration === 'generous';
  if (weak && off) {
    out.push('Both are worth a conversation.');
  } else if (weak) {
    out.push('Worth a conversation about what is being assessed here.');
  } else if (off && holdsUp) {
    // Only claim the passes hold up when they demonstrably do — never when Hit Ratio is null,
    // which is the case for a panel that has passed nobody at all.
    out.push('The gap against peers is worth a conversation, even though the passes hold up.');
  } else if (off) {
    out.push('The gap against peers is worth a conversation.');
  }

  if (row.interviews < MIN_SAMPLE_INTERVIEWS) {
    out.push(`All of this rests on ${row.interviews} interview${row.interviews === 1 ? '' : 's'}, so treat it as provisional.`);
  }
  return out;
}

interface VerdictPopoverState {
  rowKey: string;
  row: AggregatedRowResponse;
  panelScore: PanelScore;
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

/** The Panel Score's breakdown popover — docs/archive/VERDICT_TABLE_SPEC.md §3, with the Good/OK/Bad band removed. */
function VerdictPopover({
  row,
  panelScore,
  style,
}: {
  row: AggregatedRowResponse;
  panelScore: PanelScore;
  style: CSSProperties;
}) {
  const { score, provisional, breakdown } = panelScore;
  return (
    <div
      className={styles.verdictPopover}
      style={style}
      role="dialog"
      aria-label="Panel Score breakdown"
      onClick={(e) => e.stopPropagation()}
    >
      <div className={styles.verdictPopoverName}>{rowLabel(row)}</div>
      <div className={styles.verdictPopoverSub}>
        {row.skills.length > 0 ? row.skills.join(', ') : 'All skills'} &middot; {roundTakenLabel(row)} &middot;{' '}
        {row.interviews} interviews
      </div>
      <div className={styles.verdictPopoverScore}>
        <div className={`${styles.scoreRing} ${RING_CLASS[toneOf(score)]}`}>{score === null ? '—' : score}</div>
        <div>
          <div className={styles.verdictPopoverScoreLabel}>Panel Score (out of 100)</div>
          {score === null && (
            <div className={styles.verdictPopoverNote}>
              Not enough to score yet: needs passes with a final outcome and a PRMedian for this round
            </div>
          )}
          {provisional && (
            <div className={styles.verdictPopoverNote}>
              Under {MIN_SAMPLE_INTERVIEWS} interviews — the score rests on a thin sample
            </div>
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
            {VERDICT_BAR_ROWS.map(([labelText, description, key]) => (
              <div className={styles.popBarRow} key={labelText}>
                <div className={styles.popBarTop} title={description}>
                  <span className={styles.popBarLabel}>{labelText}</span>
                  <span>{formatSubScore(breakdown[key])}</span>
                </div>
                <div className={styles.popBarTrack}>
                  <div
                    className={`${styles.popBarFill} ${BAR_CLASS[toneOf(breakdown[key])]}`}
                    style={{ width: `${Math.max(0, Math.min(100, breakdown[key] ?? 0))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className={styles.verdictPopoverFooter}>
        <span className={styles.verdictPopoverReadingLabel}>Reading</span>
        {panelReading(row, breakdown).map((sentence) => (
          <span key={sentence}>{sentence} </span>
        ))}
      </div>
    </div>
  );
}

/** Which column the row-expansion's "cleared next" cell names, per this row's round (docs/archive/VERDICT_TABLE_SPEC.md §2). */
function nextGateColumnLabel(round: string | null): string {
  if (round === 'R1') return 'Cleared R2';
  if (round === 'R2') return 'Cleared TechEd';
  if (round === 'TECHED') return 'Offer';
  return 'Cleared next';
}

/**
 * NA = this panelist didn't select the candidate here, so there's no next gate — the "—" permanent-null
 * convention. PENDING = selected here, but the next round hasn't happened/been ingested yet — the "…"
 * pending convention. These read as different messages on purpose (docs/archive/VERDICT_TABLE_SPEC.md §2).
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

export function RowDetailsSkeleton() {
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

export type SortDirection = 'asc' | 'desc';

/** Value behind one column, for one row, keyed the same way as the column's `sortKeyName` below. */
function getSortValue(
  row: AggregatedRowResponse,
  key: string,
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
    case 'passrate':
      return row.passRatePct;
    case 'group':
      return row.skills.join(', ') || row.director || row.round;
    case 'panels':
      return row.panelCount;
    case 'perpanel':
      return interviewsPerPanel(row);
    case 'passes':
      return row.passes;
    case 'rejects':
      return row.interviews - row.passes;
    case 'deviation':
      return row.deviationPp;
    case 'selected':
      return row.selectedCount;
    case 'verdict':
      return getPanelScore(row).score;
    default: {
      if (!key.startsWith('custom:')) return null;
      const col = customColumns.find((c) => `custom:${c.id}` === key);
      if (!col) return null;
      const vars = rowToFormulaVars(row);
      return formulaReferencesNullVar(col.formula, vars) ? null : evaluateFormula(col.formula, vars);
    }
  }
}

/** Nulls always sort last, regardless of direction — "unknown" isn't meaningfully high or low. */
export function compareSortValues(a: string | number | null, b: string | number | null, dir: SortDirection): number {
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

/** One child dataset per non-panelist Group By view (see CHILD_DIMENSIONS), fetched once on the
 *  first expansion and filtered per parent row. */
interface ChildDataState {
  status: 'loading' | 'success' | 'error';
  rows?: AggregatedRowResponse[];
  error?: string;
}

/** Skill / Round / Director expansion: the parent row's breakdown by a second dimension. */
interface ChildrenGridRow {
  kind: 'children';
  rowKey: string;
  parentRow: AggregatedRowResponse;
  groupBy: GroupByOption;
  state: ChildDataState | undefined;
}

type GridRow = DataGridRow | RoundBreakdownGridRow | DetailGridRow | ChildrenGridRow;

/**
 * What each non-panelist view expands into (docs/FUNCTIONAL_SPEC.md, Dashboard behaviour):
 * Skill → its panelists, Round → its skills, Director → its panelists.
 */
const CHILD_DIMENSIONS: Record<Exclude<GroupByOption, 'panelist'>, GroupDimension[]> = {
  skill: ['PANELIST', 'SKILL'],
  round: ['ROUND', 'SKILL'],
  director: ['PANELIST', 'DIRECTOR'],
};

/** A parent row's children: skills by interview count (Round view), panelists by name (Skill, Director). */
function childRowsFor(parent: AggregatedRowResponse, groupBy: GroupByOption, all: AggregatedRowResponse[]) {
  if (groupBy === 'round') {
    return all.filter((c) => c.round === parent.round).sort((a, b) => b.interviews - a.interviews);
  }
  const byName = (a: AggregatedRowResponse, b: AggregatedRowResponse) => (a.name ?? '').localeCompare(b.name ?? '');
  if (groupBy === 'skill') return all.filter((c) => c.interviewSets[0] === parent.interviewSets[0]).sort(byName);
  if (groupBy === 'director') return all.filter((c) => c.director === parent.director).sort(byName);
  return [];
}

function dataRowOf(params: { data?: GridRow }): AggregatedRowResponse | null {
  return params.data && params.data.kind === 'data' ? params.data.row : null;
}

interface GridContext {
  expandedRowKeys: Set<string>;
  onVerdictClick: (rowKey: string, row: AggregatedRowResponse, panelScore: PanelScore, rect: DOMRect) => void;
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
  // The title gives the whole name back when a long one is cut to fit the column.
  return (
    <span className={styles.panelistName} title={row.name ?? undefined}>
      {row.name ?? '—'}
    </span>
  );
}

/**
 * Interviewer skills (see AggregatedRowResponse.skills). One row can carry six or more, and this
 * column is ~150px wide, so the pills are kept to a single line: the first one, then a `+n` count.
 * Wrapping them instead overflows the grid row — six pills stack to ~148px inside a 48px row and
 * bleed over the rows above and below. The full list is in the title and in the row expansion.
 */
function SkillsCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  if (row.skills.length === 0) return <span>—</span>;
  const [first, ...rest] = row.skills;
  const all = row.skills.join(', ');
  return (
    <div className={gridStyles.skillsCell} title={all}>
      <span className={gridStyles.skillTag}>{first}</span>
      {rest.length > 0 && (
        <span className={`${gridStyles.skillTag} ${gridStyles.skillTagMore}`}>+{rest.length}</span>
      )}
    </div>
  );
}

const DEVIATION_HALF_RANGE_PP = 40; // fixed so bars stay comparable across rows (docs/archive/VERDICT_TABLE_SPEC.md §7)

/**
 * The hover text behind a Deviation. It names the benchmark, because "−41.0 pp" on its own leaves
 * the reader unable to tell whether the panel was measured against 30% or 70%.
 */
function deviationTitle(value: number, median: number | null | undefined, scope: string | undefined): string {
  const direction =
    value < 0 ? 'Passes fewer candidates than peers' : value > 0 ? 'Passes more candidates than peers' : 'At the benchmark';
  if (median === null || median === undefined) return `${direction} in the same round`;
  const where = scope ? `${scope} PRMedian` : 'PRMedian';
  return `${direction}. ${where} ${median.toFixed(1)}%, this row ${(median + value).toFixed(1)}%.`;
}

/**
 * Deviation from PRMedian: the signed number in neutral text, plus a diverging bar centred on the
 * benchmark (left = rejects more than peers, right = passes more).
 *
 * Colour encodes magnitude only: within ±10 pp good, within ±20 pp watch, beyond that poor. This is
 * the original mark (docs/archive/VERDICT_TABLE_SPEC.md §7), kept on the user's call (16 Dec 2026) after a
 * neutral version and a navy/orange diverging version were both tried and read worse. It is the one
 * place outside the Panel Score breakdown card where a row carries a semantic colour.
 */
function DeviationMark({ value, median, scope }: { value: number | null; median?: number | null; scope?: string }) {
  if (value === null) return <span>—</span>;
  const magnitude = Math.abs(value);
  const fillClass =
    magnitude <= 10 ? styles.deviationFillGood : magnitude <= 20 ? styles.deviationFillWatch : styles.deviationFillPoor;
  const widthPct = (Math.min(magnitude, DEVIATION_HALF_RANGE_PP) / DEVIATION_HALF_RANGE_PP) * 50;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return (
    <span
      className={styles.deviationCell}
      title={deviationTitle(value, median, scope)}
    >
      <span className={styles.deviationValue}>
        {sign}
        {magnitude.toFixed(1)} pp
      </span>
      <span className={styles.deviationTrack} aria-hidden="true">
        <span className={styles.deviationCenterLine} />
        <span
          className={`${styles.deviationFill} ${fillClass}`}
          style={{ left: value < 0 ? `${50 - widthPct}%` : '50%', width: `${widthPct}%` }}
        />
      </span>
    </span>
  );
}

/** The Panel Score as a plain mark — for the child tables inside Skill / Director expansions. */
function PanelScorePill({ row }: { row: AggregatedRowResponse }) {
  const panelScore = getPanelScore(row);
  const qualifier = scoreQualifier(panelScore);
  if (panelScore.score === null) {
    return <span className={`${styles.statusPill} ${styles.scorePillEmpty}`}>Not scored</span>;
  }
  return (
    <span className={`${styles.statusPill} ${styles.scorePill}`}>
      {panelScore.score}
      {qualifier && <span className={styles.scoreQualifier}>{qualifier}</span>}
    </span>
  );
}

function DeviationCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  return <DeviationMark value={row.deviationPp} median={row.prMedianPct} scope={roundTakenLabel(row)} />;
}

/** The Panel Score cell: the number, clickable for the breakdown. No band, no judgement colour. */
function PanelScoreCellRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'data') return null;
  const { row, rowKey } = props.data;
  const { onVerdictClick } = contextOf(props);
  const panelScore = getPanelScore(row);
  const qualifier = scoreQualifier(panelScore);
  return (
    <button
      type="button"
      className={`${styles.statusPill} ${styles.verdictPillButton} ${panelScore.score === null ? styles.scorePillEmpty : styles.scorePill}`}
      title="Open the Panel Score breakdown"
      onClick={(e) => {
        e.stopPropagation();
        onVerdictClick(rowKey, row, panelScore, e.currentTarget.getBoundingClientRect());
      }}
    >
      {panelScore.score === null ? 'Not scored' : panelScore.score}
      {qualifier && <span className={styles.scoreQualifier}>{qualifier}</span>}
    </button>
  );
}

/** Full-width round breakdown table — its own small header (Round / Interviews / Pass / Reject /
 *  Pass Rate / Deviation from PRMedian / Selected, docs/FUNCTIONAL_SPEC.md) with one line per round the panelist has data for, straight off
 *  AggregatedRowResponse's r1/r2/techEd (the Group By Panelist API response — no extra fetch).
 *  Deliberately a separate mini-table rather than reusing the main columns, since most of those
 *  (Panelist Email, Skills, Pending, Hit Ratio, Panel Score) don't apply at a single-round level. */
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
                  <th title={INFO.round}>Round</th>
                  <th title={INFO.interviews}>Interviews</th>
                  <th title={INFO.pass}>Pass</th>
                  <th title={INFO.reject}>Reject</th>
                  <th title={INFO.passRate}>Pass Rate</th>
                  <th title={INFO.deviation}>Deviation from PRMedian</th>
                  <th title={INFO.selected}>Selected</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((round) => {
                  const stats = roundStatsFor(row, round);
                  const rate = stats.passRatePct;
                  return (
                    <tr key={round}>
                      <td>
                      <span className={gridStyles.roundBreakdownRoundCell}>{ROUND_LABEL[round] ?? round}</span>
                    </td>
                      <td className={styles.mono}>{stats.interviews}</td>
                      <td className={styles.mono}>{stats.passes}</td>
                      <td className={styles.mono}>{stats.rejects}</td>
                      <td className={styles.mono}>{rate !== null ? `${rate.toFixed(1)}%` : '—'}</td>
                      <td>
                        <DeviationMark
                          value={stats.deviationPp}
                          median={stats.prMedianPct}
                          scope={ROUND_LABEL[round] ?? round}
                        />
                      </td>
                      <td className={styles.mono}>{stats.selected}</td>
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
 *  list across every round, fetched once per panelist (docs/archive/VERDICT_TABLE_SPEC.md §2). */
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
              {details.data!.length} interviews &middot; {details.data!.filter((d) => d.outcome === 'PASS').length} passed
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
                  <th title={INFO.candidate}>Candidate</th>
                  <th title={INFO.skill}>Skill</th>
                  <th title={INFO.round}>Round</th>
                  <th title={INFO.interviewDate}>Interview date</th>
                  <th title={INFO.outcome}>Outcome</th>
                  <th title={INFO.nextGate}>{nextGateColumnLabel(row.round)}</th>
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

/** Full-width expansion for the Skill, Round and Director views — a child table per parent row. */
function ChildrenFullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'children') return null;
  const { parentRow, groupBy, state } = props.data;
  const children = state?.status === 'success' ? childRowsFor(parentRow, groupBy, state.rows!) : [];
  const kicker = groupBy === 'round' ? 'Skills in this round' : 'Panelists';
  return (
    <div className={gridStyles.detailFullWidth}>
      <div className={styles.detailInner}>
        <div className={styles.detailLabel}>
          <span className={styles.detailLabelParts}>
            <span className={styles.detailLabelKicker}>{kicker}</span>
            <span className={styles.detailLabelName}>{groupRowLabel(parentRow, groupBy)}</span>
          </span>
          {state?.status === 'success' && (
            <span className={styles.detailLabelMore}>
              {children.length} {groupBy === 'round' ? 'skill' : 'panelist'}
              {children.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {state?.status === 'loading' && <RowDetailsSkeleton />}
        {state?.status === 'error' && <p className={styles.detailError}>{state.error}</p>}
        {state?.status === 'success' && children.length === 0 && (
          <p className={styles.detailEmpty}>Nothing to show for this row in the selected period.</p>
        )}
        {state?.status === 'success' && children.length > 0 && (
          <div className={styles.detailScroll}>
            <table className={styles.detailTable}>
              <thead>
                {groupBy === 'round' ? (
                  <tr>
                    <th title={INFO.skill}>Skill</th>
                    <th title={INFO.interviews}>Interviews</th>
                    <th title={INFO.pass}>Pass</th>
                    <th title={INFO.reject}>Reject</th>
                    <th title={INFO.passRate}>Pass Rate</th>
                    <th title={INFO.selected}>Selected</th>
                  </tr>
                ) : (
                  <tr>
                    <th title={INFO.panelist}>Panelist</th>
                    {groupBy === 'director' && <th title={INFO.skills}>Skills</th>}
                    <th title={INFO.interviews}>Interviews</th>
                    <th title={INFO.passRate}>Pass Rate</th>
                    <th title={INFO.deviation}>Deviation from PRMedian</th>
                    <th title={INFO.hitRatio}>Hit Ratio</th>
                    <th title={INFO.panelScore}>Panel Score</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {children.map((c, i) =>
                  groupBy === 'round' ? (
                    <tr key={`${c.interviewSets.join(',')}-${i}`}>
                      <td>
                        <span className={styles.skillMini}>{c.skills.join(', ') || 'Unspecified'}</span>
                      </td>
                      <td className={styles.mono}>{c.interviews}</td>
                      <td className={styles.mono}>{c.passes}</td>
                      <td className={styles.mono}>{c.interviews - c.passes}</td>
                      <td className={styles.mono}>{pct(c.passRatePct)}</td>
                      <td className={styles.mono}>{c.selectedCount}</td>
                    </tr>
                  ) : (
                    <tr key={`${c.email ?? c.name}-${i}`}>
                      <td>{c.name ?? '—'}</td>
                      {groupBy === 'director' && (
                        <td>
                          <span className={gridStyles.truncateCell} title={c.skills.join(', ')}>
                            {c.skills.join(', ') || '—'}
                          </span>
                        </td>
                      )}
                      <td className={styles.mono}>{c.interviews}</td>
                      <td className={styles.mono}>{pct(c.passRatePct)}</td>
                      <td>
                        <DeviationMark value={c.deviationPp} median={c.prMedianPct} scope={roundTakenLabel(c)} />
                      </td>
                      <td className={styles.mono}>{pct(c.hitRatioPct)}</td>
                      <td>
                        <PanelScorePill row={c} />
                      </td>
                    </tr>
                  )
                )}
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
  if (props.data.kind === 'children') return <ChildrenFullWidthRenderer {...props} />;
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

function estimateChildrenHeight(row: ChildrenGridRow): number {
  const CHROME = 64;
  const state = row.state;
  if (!state || state.status === 'loading') return CHROME + 50;
  if (state.status === 'error') return CHROME + 22;
  const count = childRowsFor(row.parentRow, row.groupBy, state.rows!).length;
  if (count === 0) return CHROME + 22;
  return CHROME + Math.min(220, 30 + count * 37) + 2;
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

/**
 * The two buttons at the right of a table header: the read-only Ratio Guide, then the custom
 * column builder. Shared by ResultsGrid and RecruiterGrid so both tabs put them in the same place.
 * The builder carries a count once columns exist, so it is clear the table has been changed.
 */
export function TableToolActions({
  customColumnCount,
  onOpenRatioGuide,
  onOpenCustomColumns,
}: {
  customColumnCount: number;
  onOpenRatioGuide: () => void;
  onOpenCustomColumns: () => void;
}) {
  return (
    <div className={styles.toolBtnGroup}>
      <button type="button" className={styles.ratioGuideBtn} onClick={onOpenRatioGuide} title="How every number in this table is worked out">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z" />
          <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
        </svg>
        Ratio Guide
      </button>
      <button
        type="button"
        className={`${styles.ratioGuideBtn} ${styles.customColBtn}`}
        onClick={onOpenCustomColumns}
        title="Add a column calculated from your own formula"
        aria-label={customColumnCount > 0 ? `Custom columns, ${customColumnCount} added` : 'Add a custom column'}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Custom column
        {customColumnCount > 0 && <span className={styles.toolBtnCount}>{customColumnCount}</span>}
      </button>
    </div>
  );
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
  /** Hover text explaining the column (utils/columnInfo.ts). */
  title?: string;
}

/** Custom header cell — reuses `.sortableHeader`/`.sortHeaderInner`/`.sortArrow`/`.sortArrowActive`
 *  verbatim so it looks identical to the old <th>-based SortableHeader, but drives our own
 *  single-column sort state instead of ag-Grid's native column sorting (see ResultsGrid's
 *  `handleSort` for why: it's the same toggle logic the table already had, just relocated). */
function SortableHeaderRenderer(props: CustomHeaderProps<GridRow> & SortableHeaderExtraParams) {
  const { displayName, sortKeyName, activeSortKey, sortDir, onSort, align = 'left', title } = props;
  const isActive = activeSortKey === sortKeyName;
  return (
    <div
      title={title}
      className={styles.sortableHeader}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: align === 'center' ? 'center' : 'flex-start',
        // The sort arrow hangs into the cell's right padding (see .sortArrow), outside this box.
        overflow: 'visible',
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

/**
 * The narrowest a column can be without clipping its heading: the uppercase label at 0.775rem with
 * 0.05em tracking, the sort arrow and the cell padding. Columns used to get a fixed 130px whatever
 * their label, which cut the centred "Interviews per Panel" to "ERVIEWS PER PANE" at both ends.
 *
 * Measured in Chrome on 22 Dec 2026: about 7.8px a character, plus 32px of padding. The sort arrow
 * sits in the right padding (DashboardPage.module.css .sortArrow), so it needs no width of its own.
 * The figures below leave a few pixels over for fonts that render wider.
 */
export function headerMinWidth(label: string): number {
  return Math.ceil(label.length * HEADER_CHAR_PX) + HEADER_CHROME_PX;
}
const HEADER_CHAR_PX = 8.4;
const HEADER_CHROME_PX = 36;

/** A heading that does not sort, with the same label style and hover text as the sortable ones. */
function PlainHeaderRenderer(props: CustomHeaderProps<GridRow> & { title?: string }) {
  return (
    <div title={props.title} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center' }}>
      <span className={gridStyles.headerLabelText}>{props.displayName}</span>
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
  period: PeriodSelection;
  /** Whether pending candidates count in Hit Ratio — child tables are fetched with the same setting. */
  includePending: boolean;
  customColumns: CustomRatioColumn[];
  onOpenRatioGuide: () => void;
  onOpenCustomColumns: () => void;
}

export function ResultsGrid({
  statsRows,
  statsLoading,
  statsError,
  groupBy,
  period,
  includePending,
  customColumns,
  onOpenRatioGuide,
  onOpenCustomColumns,
}: ResultsGridProps) {
  // Row-expansion (docs/archive/VERDICT_TABLE_SPEC.md §2): only the panelist row itself is expandable.
  // Expanding it reveals the round breakdown table (R1/R2/TechEd, straight off this row's own
  // r1/r2/techEd — no fetch) plus the full (all-rounds) interview list, fetched once from the
  // row-expansion drill-down API and cached by the panelist row's own key.
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [rowDetailsCache, setRowDetailsCache] = useState<Record<string, RowDetailsState>>({});
  const [childData, setChildData] = useState<Partial<Record<GroupByOption, ChildDataState>>>({});
  const [verdictPopover, setVerdictPopover] = useState<VerdictPopoverState | null>(null);
  const benchmarks = useMemo(() => roundBenchmarks(statsRows), [statsRows]);
  const [sort, setSort] = useState<{ key: string | null; dir: SortDirection }>({ key: null, dir: 'asc' });
  const { key: sortKey, dir: sortDir } = sort;
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');

  const gridApiRef = useRef<GridApi<GridRow> | null>(null);

  // Key and direction move together in one updater. They used to be two states, with setSortDir
  // called from inside the setSortKey updater — under StrictMode React runs an updater twice, so
  // the nested toggle fired twice and a second click on the same column landed back on 'asc'.
  const handleSort = useCallback((key: string) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    );
    setPage(1);
  }, []);

  // New data (new group-by/period/upload) resets paging and any expansion/popover state — mirrors
  // what the old fetch-success handler did inline. Sorting on its own does NOT clear expansion state.
  useEffect(() => {
    setPage(1);
    setExpandedRowKeys(new Set());
    setRowDetailsCache({});
    setChildData({});
    setVerdictPopover(null);
  }, [statsRows]);

  // Search narrows which rows are visible without touching statsRows itself — PRMedian comes from
  // the backend over every panelist in the period, so searching never changes a row's Deviation —
  // deliberately kept separate from the reset above so the query survives a Group By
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
          // A panelist whose source value isn't an email (e.g. "Amit Verma", or "Unassigned TechEd
          // panelist") has email null and name = that raw value. Sending nothing here would drop
          // the panelist filter and list every panelist's interviews for the skill.
          panelist: row.email ?? row.name ?? undefined,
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

  const loadChildData = useCallback(
    async (view: Exclude<GroupByOption, 'panelist'>) => {
      setChildData((prev) => ({ ...prev, [view]: { status: 'loading' } }));
      try {
        const { from, to } = periodToRange(period);
        const rows = await fetchStats({ groupBy: CHILD_DIMENSIONS[view], from, to, includePending });
        setChildData((prev) => ({ ...prev, [view]: { status: 'success', rows } }));
      } catch (err) {
        setChildData((prev) => ({
          ...prev,
          [view]: {
            status: 'error',
            error: err instanceof ApiError ? err.message : 'Unexpected error while loading this breakdown.',
          },
        }));
      }
    },
    [period, includePending]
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
    if (!opening) return;
    if (groupBy === 'panelist') {
      if (!rowDetailsCache[rowKey]) void loadRowDetails(rowKey, row);
    } else if (!childData[groupBy] || childData[groupBy]?.status === 'error') {
      void loadChildData(groupBy);
    }
  };

  const handleVerdictClick = useCallback(
    (rowKey: string, row: AggregatedRowResponse, panelScore: PanelScore, rect: DOMRect) => {
      setVerdictPopover((prev) => (prev?.rowKey === rowKey ? null : { rowKey, row, panelScore, rect }));
    },
    []
  );

  // Panel Score popover closes on any click outside it (the pill's own click handler stops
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
    if (!sortKey) {
      return groupBy === 'round'
        ? [...filteredRows].sort((a, b) => ROUND_ORDER.indexOf(a.round ?? '') - ROUND_ORDER.indexOf(b.round ?? ''))
        : filteredRows;
    }
    return [...filteredRows].sort((a, b) =>
      compareSortValues(getSortValue(a, sortKey, customColumns), getSortValue(b, sortKey, customColumns), sortDir)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredRows, sortKey, sortDir, customColumns, groupBy]);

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
      const rowKey = `${groupRowLabel(row, groupBy)}-${row.interviewSets.join(',')}-${row.round ?? ''}-${rangeStart + index}`;
      out.push({ kind: 'data', rowKey, row });
      if (!expandedRowKeys.has(rowKey)) return;
      if (groupBy === 'panelist') {
        out.push({ kind: 'roundBreakdown', rowKey: `${rowKey}::roundBreakdown`, parentRow: row });
        out.push({ kind: 'detail', rowKey: `${rowKey}::detail`, parentRow: row, details: rowDetailsCache[rowKey] });
      } else {
        out.push({ kind: 'children', rowKey: `${rowKey}::children`, parentRow: row, groupBy, state: childData[groupBy] });
      }
    });
    return out;
  }, [pagedRows, rangeStart, expandedRowKeys, rowDetailsCache, childData, groupBy]);

  useEffect(() => {
    gridApiRef.current?.resetRowHeights();
  }, [rowData]);

  const getRowId = useCallback((params: GetRowIdParams<GridRow>) => {
    const d = params.data;
    if (d.kind !== 'data') return d.rowKey;
    return `data:${d.rowKey}`;
  }, []);

  const isFullWidthRow = useCallback((params: IsFullWidthRowParams<GridRow>) => {
    const kind = params.rowNode.data?.kind;
    return kind === 'roundBreakdown' || kind === 'detail' || kind === 'children';
  }, []);

  const getRowHeight = useCallback((params: RowHeightParams<GridRow>) => {
    const data = params.data;
    if (!data) return undefined;
    if (data.kind === 'roundBreakdown') return estimateRoundBreakdownHeight(data.parentRow);
    if (data.kind === 'detail') return estimateDetailRowHeight(data.details);
    if (data.kind === 'children') return estimateChildrenHeight(data);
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
    () => ({ expandedRowKeys, onVerdictClick: handleVerdictClick }),
    [expandedRowKeys, handleVerdictClick]
  );

  const columnDefs = useMemo<ColDef<GridRow>[]>(() => {
    const sortableHeader = (
      label: string,
      sortKeyName: string,
      align: 'left' | 'center' = 'left',
      title?: string
    ): Partial<ColDef<GridRow>> => ({
      headerName: label,
      headerComponent: SortableHeaderRenderer,
      headerComponentParams: {
        sortKeyName,
        activeSortKey: sortKey,
        sortDir,
        onSort: handleSort,
        align,
        title,
      } satisfies SortableHeaderExtraParams,
      ...(align === 'center' ? { cellClass: gridStyles.numericCell } : {}),
    });

    const panelistCols: ColDef<GridRow>[] = [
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
        ...sortableHeader('Panelist', 'name', 'left', INFO.panelist),
        flex: 1.2,
        minWidth: 150,
        cellRenderer: PanelistNameCellRenderer,
      },
      {
        colId: 'skills',
        ...sortableHeader('Skills', 'skills', 'left', INFO.skills),
        flex: 1,
        minWidth: 140,
        cellRenderer: SkillsCellRenderer,
      },
      {
        colId: 'round',
        ...sortableHeader('Rounds', 'round', 'center', INFO.rounds),
        width: Math.max(110, headerMinWidth('Rounds')),
        minWidth: Math.max(110, headerMinWidth('Rounds')),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? roundTakenLabel(row) : '';
        },
      },
      {
        colId: 'interviews',
        ...sortableHeader('Interviews', 'interviews', 'center', INFO.interviews),
        width: Math.max(115, headerMinWidth('Interviews')),
        minWidth: Math.max(115, headerMinWidth('Interviews')),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.interviews : '';
        },
      },
      {
        colId: 'passrate',
        ...sortableHeader('Pass Rate', 'passrate', 'center', INFO.passRate),
        width: Math.max(120, headerMinWidth('Pass Rate')),
        minWidth: Math.max(120, headerMinWidth('Pass Rate')),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? `${row.passRatePct.toFixed(1)}%` : '';
        },
      },
      {
        colId: 'deviation',
        ...sortableHeader('Deviation from PRMedian', 'deviation', 'left', INFO.deviation),
        width: Math.max(230, headerMinWidth('Deviation from PRMedian')),
        minWidth: Math.max(230, headerMinWidth('Deviation from PRMedian')),
        cellRenderer: DeviationCellRenderer,
      },
      {
        colId: 'selected',
        ...sortableHeader('Selected', 'selected', 'center', INFO.selected),
        width: Math.max(110, headerMinWidth('Selected')),
        minWidth: Math.max(110, headerMinWidth('Selected')),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          return row ? row.selectedCount : '';
        },
      },
      {
        colId: 'hitratio',
        ...sortableHeader('Hit Ratio', 'hitratio', 'center', INFO.hitRatio),
        width: Math.max(110, headerMinWidth('Hit Ratio')),
        minWidth: Math.max(110, headerMinWidth('Hit Ratio')),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          return row.hitRatioPct !== null ? `${row.hitRatioPct.toFixed(1)}%` : '—';
        },
      },
    ];


    const groupCol = (label: string, title: string): ColDef<GridRow> => ({
      colId: 'group',
      ...sortableHeader(label, 'group', 'left', title),
      flex: 1,
      minWidth: 180,
      valueGetter: (p) => {
        const row = dataRowOf(p);
        return row ? groupRowLabel(row, groupBy) : '';
      },
      cellClass: styles.panelistName,
    });
    const countCol = (
      colId: string,
      label: string,
      title: string,
      pick: (row: AggregatedRowResponse) => string | number
    ): ColDef<GridRow> => ({
      colId,
      ...sortableHeader(label, colId, 'center', title),
      width: Math.max(130, headerMinWidth(label)),
      minWidth: Math.max(130, headerMinWidth(label)),
      valueGetter: (p) => {
        const row = dataRowOf(p);
        return row ? pick(row) : '';
      },
    });

    const viewCols: Record<GroupByOption, ColDef<GridRow>[]> = {
      panelist: panelistCols,
      // Skill: do we have enough panels for each skill, and is interviewing for it going smoothly?
      skill: [
      {
        colId: 'expander',
        headerName: '',
        width: 44,
        minWidth: 44,
        maxWidth: 44,
        cellClass: styles.expanderCell,
        cellStyle: { paddingLeft: 4, paddingRight: 4 },
        cellRenderer: ExpanderCellRenderer,
      },
        groupCol('Skill', INFO.skill),
        countCol('panels', 'Panels', INFO.panels, (r) => r.panelCount),
        countCol('interviews', 'Interviews', INFO.interviews, (r) => r.interviews),
        countCol('perpanel', 'Interviews per Panel', INFO.interviewsPerPanel, (r) => {
          const v = interviewsPerPanel(r);
          return v === null ? '—' : v.toFixed(1);
        }),
        countCol('passrate', 'Pass Rate', INFO.passRate, (r) => pct(r.passRatePct)),
        countCol('selected', 'Selected', INFO.selected, (r) => r.selectedCount),
        countCol('hitratio', 'Hit Ratio', INFO.hitRatio, (r) => pct(r.hitRatioPct)),
      ],
      // Round: how many candidates pass each round overall (expands into its skills).
      round: [
      {
        colId: 'expander',
        headerName: '',
        width: 44,
        minWidth: 44,
        maxWidth: 44,
        cellClass: styles.expanderCell,
        cellStyle: { paddingLeft: 4, paddingRight: 4 },
        cellRenderer: ExpanderCellRenderer,
      },
        groupCol('Round', INFO.roundGroup),
        countCol('interviews', 'Interviews', INFO.interviews, (r) => r.interviews),
        countCol('passes', 'Pass', INFO.pass, (r) => r.passes),
        countCol('rejects', 'Reject', INFO.reject, (r) => r.interviews - r.passes),
        countCol('passrate', 'Pass Rate', INFO.passRate, (r) => pct(r.passRatePct)),
        countCol('selected', 'Selected', INFO.selected, (r) => r.selectedCount),
      ],
      // Director: how is each director's bench of panels performing? (expands into its panelists)
      director: [
      {
        colId: 'expander',
        headerName: '',
        width: 44,
        minWidth: 44,
        maxWidth: 44,
        cellClass: styles.expanderCell,
        cellStyle: { paddingLeft: 4, paddingRight: 4 },
        cellRenderer: ExpanderCellRenderer,
      },
        groupCol('Director', INFO.director),
        countCol('panels', 'Panels', INFO.panels, (r) => r.panelCount),
        {
          colId: 'panelsbyskill',
          headerName: 'Panels by skill',
          headerComponent: PlainHeaderRenderer,
          headerComponentParams: { title: INFO.panelsBySkill },
          flex: 1.4,
          minWidth: 220,
          valueGetter: (p) => {
            const row = dataRowOf(p);
            return row ? panelsBySkillLabel(row) : '';
          },
          tooltipValueGetter: (p) => {
            const row = dataRowOf(p);
            return row ? panelsBySkillLabel(row) : '';
          },
        },
        countCol('interviews', 'Interviews', INFO.interviews, (r) => r.interviews),
        countCol('passrate', 'Pass Rate', INFO.passRate, (r) => pct(r.passRatePct)),
        countCol('hitratio', 'Hit Ratio', INFO.hitRatio, (r) => pct(r.hitRatioPct)),
      ],
    };
    const cols = viewCols[groupBy];

    for (const col of customColumns) {
      cols.push({
        colId: `custom:${col.id}`,
        ...sortableHeader(col.name, `custom:${col.id}`, 'left', `Custom ratio: ${col.formula}`),
        minWidth: Math.max(150, headerMinWidth(col.name)),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          const vars = rowToFormulaVars(row);
          if (formulaReferencesNullVar(col.formula, vars)) return '—';
          const value = evaluateFormula(col.formula, vars);
          return value !== null ? `${value.toFixed(col.decimals)}${col.suffix}` : '—';
        },
      });
    }

    if (groupBy === 'panelist') {
      cols.push({
        colId: 'verdict',
        ...sortableHeader('Panel Score', 'verdict', 'left', INFO.panelScore),
        // The cell holds a score chip and, under 5 interviews, "low sample": 160px fits both.
        width: Math.max(160, headerMinWidth('Panel Score')),
        minWidth: Math.max(160, headerMinWidth('Panel Score')),
        cellRenderer: PanelScoreCellRenderer,
      });
    }

    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customColumns, sortKey, sortDir, handleSort, groupBy]);

  return (
    <section className={styles.tableContainer}>
      <div className={styles.tableHeader}>
        <div>
          <h2 className={styles.tableTitle}>{VIEW_TITLE[groupBy]}</h2>
          <p className={styles.tableSubtitle}>
            {statsRows
              ? searchQuery.trim()
                ? `Showing ${filteredRows?.length ?? 0} of ${statsRows.length} ${GROUP_LABEL[groupBy].toLowerCase()}${statsRows.length === 1 ? '' : 's'} matching "${searchQuery.trim()}".`
                : `Showing ${statsRows.length} ${GROUP_LABEL[groupBy].toLowerCase()}${statsRows.length === 1 ? '' : 's'}, grouped by ${GROUP_LABEL[groupBy].toLowerCase()}, ${periodLabel(period)}.`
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
                placeholder="Search panelist, skill…"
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
          <TableToolActions
            customColumnCount={customColumns.length}
            onOpenRatioGuide={onOpenRatioGuide}
            onOpenCustomColumns={onOpenCustomColumns}
          />
        </div>
      </div>

      {benchmarks.length > 0 && (
        <div
          className={styles.benchmarkStrip}
          title={`Median Pass Rate of panelists with ${MIN_SAMPLE_INTERVIEWS}+ interviews in each round, ${periodLabel(period)}. Every Deviation below is measured against these. Full definition in the Ratio Guide.`}
        >
          <span className={styles.benchmarkLabel}>PRMedian benchmark</span>
          {benchmarks.map(([round, median]) => (
            <span className={styles.benchmarkItem} key={round}>
              <span className={styles.benchmarkRound}>{round}</span>
              <span className={styles.benchmarkValue}>{median.toFixed(1)}%</span>
            </span>
          ))}
        </div>
      )}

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
              // Same as the Recruiter grid: ag-Grid's default 2s wait made the "Panels by skill"
              // tooltip look missing.
              tooltipShowDelay={300}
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
            panelScore={verdictPopover.panelScore}
            style={computeVerdictPopoverStyle(verdictPopover.rect)}
          />,
          document.body
        )}
    </section>
  );
}

export default ResultsGrid;
