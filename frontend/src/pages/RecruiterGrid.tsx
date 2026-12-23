/**
 * Recruiter Stats table (ag-Grid), built on ResultsGrid's theme and CSS so the two tabs look the
 * same. Metrics come from /api/recruiters/*; the grid only formats them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { CustomCellRendererProps, CustomHeaderProps } from 'ag-grid-react';
import {
  AllCommunityModule,
  ModuleRegistry,
  type ColDef,
  type GetRowIdParams,
  type GridApi,
  type GridReadyEvent,
  type IsFullWidthRowParams,
  type RowClickedEvent,
  type RowHeightParams,
} from 'ag-grid-community';
import { ApiError, fetchRecruiterCandidates } from '../api/client';
import type { RecruiterCandidateResponse, RecruiterRowResponse } from '../api/types';
import {
  evaluateFormula,
  formulaReferencesNullVar,
  type CustomRatioColumn,
  type CustomRatioVars,
} from '../utils/customRatio';
import { periodLabel, periodToRange, type PeriodSelection } from '../utils/dashboardShared';
import { RECRUITER_COLUMN_INFO as INFO } from '../utils/columnInfo';
import { RowDetailsSkeleton, TableToolActions, compareSortValues, gridTheme, headerMinWidth, type SortDirection } from './ResultsGrid';
import styles from './DashboardPage.module.css';
import gridStyles from './ResultsGrid.module.css';
import recruiterStyles from './RecruiterGrid.module.css';

ModuleRegistry.registerModules([AllCommunityModule]);

/**
 * The Recruiters tab (docs/PRD_RECRUITER_ANALYSIS.md §7): one row per recruiter, expanding into a
 * funnel breakdown and the candidates behind it. Deliberately built from the same pieces as
 * ResultsGrid — its grid theme, CSS modules, sortable header, expander and full-width detail rows —
 * so the two tabs look and behave the same. Every number comes from /api/recruiters/*; this file
 * only formats them.
 */

const PAGE_SIZE = 20;
const ROUND_LABEL: Record<string, string> = { R1: 'R1', R2: 'R2', TECHED: 'TechEd' };

function pct(value: number | null): string {
  return value !== null ? `${value.toFixed(1)}%` : '—';
}

/** Interviews per Hire is a plain ratio, so no % sign. */
function perHire(value: number | null): string {
  return value !== null ? value.toFixed(1) : '—';
}

function ofLabel(cleared: number, total: number): string {
  return total > 0 ? `${cleared} of ${total}` : 'No candidates reached this round';
}

/**
 * Maps a recruiter row onto the variable names custom formulas can reference. Keep this in step
 * with RECRUITER_SAMPLE_VARS in customRatio.ts and the variable table in RatioGuideModal — a name
 * missing from any of the three is a formula that validates and then silently reads as "—".
 *
 * The rates are null when their denominator is zero, which is why they are passed through as-is:
 * formulaReferencesNullVar then blanks the cell instead of letting null coerce to 0.
 */
function rowToFormulaVars(row: RecruiterRowResponse): CustomRatioVars {
  return {
    Candidates: row.candidates,
    Interviews: row.interviews,
    R1Interviews: row.r1Interviews,
    R2Interviews: row.r2Interviews,
    TechEdInterviews: row.techEdInterviews,
    R1Candidates: row.r1Candidates,
    R1Cleared: row.r1Cleared,
    R1ClearRate: row.r1ClearRatePct,
    R2Candidates: row.r2Candidates,
    R2Cleared: row.r2Cleared,
    R2ClearRate: row.r2ClearRatePct,
    TechEdCandidates: row.techEdCandidates,
    TechEdSelected: row.techEdSelected,
    TechEdClearRate: row.techEdClearRatePct,
    Selected: row.selected,
    Rejected: row.rejected,
    Pending: row.pending,
    ConversionRate: row.conversionRatePct,
    InterviewsPerHire: row.interviewsPerHire,
    Joined: row.statusJoined,
    DroppedAfterSelect: row.statusDroppedAfterSelect,
    DocumentMismatch: row.statusDocumentMismatch,
    StatusRejected: row.statusRejected,
    InProgress: row.statusInProgress,
    RejectedAtR1: row.rejectedAtR1,
    RejectedAtR2: row.rejectedAtR2,
    RejectedAtTechEd: row.rejectedAtTechEd,
    Mismatches: row.recruiterMismatches,
  };
}

interface CandidatesState {
  status: 'loading' | 'success' | 'error';
  data?: RecruiterCandidateResponse[];
  error?: string;
}

interface DataGridRow {
  kind: 'data';
  rowKey: string;
  row: RecruiterRowResponse;
}

/** The funnel table under an expanded recruiter — straight off the row, no fetch. */
interface FunnelGridRow {
  kind: 'funnel';
  rowKey: string;
  parentRow: RecruiterRowResponse;
}

/** The candidate list under an expanded recruiter — fetched once, on first expansion. */
interface CandidatesGridRow {
  kind: 'candidates';
  rowKey: string;
  parentRow: RecruiterRowResponse;
  state: CandidatesState | undefined;
}

type GridRow = DataGridRow | FunnelGridRow | CandidatesGridRow;

interface GridContext {
  expandedRowKeys: Set<string>;
  includePending: boolean;
}

function contextOf(params: { context?: unknown }): GridContext {
  return params.context as GridContext;
}

function dataRowOf(params: { data?: GridRow }): RecruiterRowResponse | null {
  return params.data && params.data.kind === 'data' ? params.data.row : null;
}

function getSortValue(
  row: RecruiterRowResponse,
  key: string,
  customColumns: CustomRatioColumn[]
): string | number | null {
  switch (key) {
    case 'recruiter':
      return row.recruiter;
    case 'candidates':
      return row.candidates;
    case 'interviews':
      return row.interviews;
    case 'r1':
      return row.r1ClearRatePct;
    case 'conversion':
      return row.conversionRatePct;
    case 'perhire':
      return row.interviewsPerHire;
    case 'dropoff':
      return row.topDropOff ? ['R1', 'R2', 'TECHED'].indexOf(row.topDropOff) : null;
    default: {
      if (!key.startsWith('custom:')) return null;
      const col = customColumns.find((c) => `custom:${c.id}` === key);
      if (!col) return null;
      const vars = rowToFormulaVars(row);
      return formulaReferencesNullVar(col.formula, vars) ? null : evaluateFormula(col.formula, vars);
    }
  }
}

/** Same chevron as ResultsGrid's expander; the whole row toggles expansion (see onRowClicked). */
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

function RecruiterNameCellRenderer(props: CustomCellRendererProps<GridRow>) {
  const row = dataRowOf(props);
  if (!row) return null;
  return (
    <span className={`${styles.panelistName} ${row.unassigned ? recruiterStyles.unassignedName : ''}`}>
      {row.recruiter}
    </span>
  );
}

function RoundResult({ result }: { result: 'PASS' | 'FAIL' | null }) {
  if (result === null) return <span className={styles.nextGateNil}>—</span>;
  return (
    <span className={result === 'PASS' ? styles.outcomePass : styles.outcomeFail}>
      {result === 'PASS' ? 'Pass' : 'Fail'}
    </span>
  );
}

const FINAL_OUTCOME_LABEL: Record<RecruiterCandidateResponse['finalOutcome'], string> = {
  SELECTED: 'Selected',
  REJECTED: 'Rejected',
  PENDING: 'Pending',
};

function FinalOutcomeCell({ candidate }: { candidate: RecruiterCandidateResponse }) {
  const className =
    candidate.finalOutcome === 'SELECTED'
      ? styles.nextGateYes
      : candidate.finalOutcome === 'REJECTED'
        ? styles.nextGateNo
        : styles.nextGatePending;
  return (
    <span className={className} title={candidate.basis}>
      {FINAL_OUTCOME_LABEL[candidate.finalOutcome]}
    </span>
  );
}

/** Funnel breakdown: one line per stage, then the final outcome, from the row itself. */
function FunnelFullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'funnel') return null;
  const row = props.data.parentRow;
  const { includePending } = contextOf(props);
  const resolved = row.selected + row.rejected + (includePending ? row.pending : 0);
  const stages = [
    { label: 'R1', total: row.r1Candidates, cleared: row.r1Cleared, rate: row.r1ClearRatePct },
    { label: 'R2', total: row.r2Candidates, cleared: row.r2Cleared, rate: row.r2ClearRatePct },
    { label: 'TechEd', total: row.techEdCandidates, cleared: row.techEdSelected, rate: row.techEdClearRatePct },
  ];
  // Every TechEd "Final Status" wording funnels into these five groups on the backend; only the
  // non-zero ones are shown, and the whole line is dropped when the data has no Final Status.
  const statusGroups: [string, number][] = [
    ['joined', row.statusJoined],
    ['dropped after select', row.statusDroppedAfterSelect],
    ['document mismatch', row.statusDocumentMismatch],
    ['rejected', row.statusRejected],
    ['in progress', row.statusInProgress],
  ];
  const notes = [
    `${row.pending} pending`,
    ...(row.finalStatusAvailable
      ? statusGroups.filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label}`)
      : ['no final status in this data']),
    row.recruiterMismatches > 0
      ? `${row.recruiterMismatches} interview${row.recruiterMismatches === 1 ? '' : 's'} scheduled by someone else`
      : null,
  ].filter((n): n is string => n !== null);

  return (
    <div className={gridStyles.detailFullWidth}>
      <div className={styles.detailInner}>
        <div className={styles.detailLabel}>
          <span className={styles.detailLabelParts}>
            <span className={styles.detailLabelKicker}>Funnel breakdown</span>
            <span className={styles.detailLabelName}>{row.recruiter}</span>
            <span className={styles.detailLabelMeta}>
              {row.candidates} candidate{row.candidates === 1 ? '' : 's'} &middot; R1 {row.r1Interviews} &middot; R2{' '}
              {row.r2Interviews} &middot; TechEd {row.techEdInterviews} interviews
            </span>
          </span>
        </div>
        <div className={gridStyles.roundBreakdownCard}>
          <table className={styles.detailTable}>
            <thead>
              <tr>
                <th title={INFO.stage}>Stage</th>
                <th title={INFO.stageCandidates}>Candidates</th>
                <th title={INFO.stageCleared}>Cleared</th>
                <th title={INFO.stageRejected}>Rejected</th>
                <th title={INFO.stageClearRate}>Clear Rate</th>
              </tr>
            </thead>
            <tbody>
              {stages.map((s) => (
                <tr key={s.label}>
                  <td>
                    <span className={gridStyles.roundBreakdownRoundCell}>{s.label}</span>
                  </td>
                  <td className={styles.mono}>{s.total}</td>
                  <td className={styles.mono}>{s.cleared}</td>
                  <td className={styles.mono}>{s.total - s.cleared}</td>
                  <td className={styles.mono}>{pct(s.rate)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <span className={gridStyles.roundBreakdownRoundCell}>Final</span>
                </td>
                <td className={styles.mono} title={includePending ? 'Selected + Rejected + Pending' : 'Selected + Rejected'}>
                  {resolved}
                </td>
                <td className={styles.mono}>{row.selected}</td>
                <td className={styles.mono}>{row.rejected}</td>
                <td className={styles.mono}>{pct(row.conversionRatePct)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={recruiterStyles.funnelNotes}>{notes.join(' · ')}</p>
      </div>
    </div>
  );
}

/** The candidates behind a recruiter row, most recent interview first. */
function CandidatesFullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data || props.data.kind !== 'candidates') return null;
  const { parentRow: row, state } = props.data;
  return (
    <div className={gridStyles.detailFullWidth}>
      <div className={styles.detailInner}>
        <div className={styles.detailLabel}>
          <span className={styles.detailLabelParts}>
            <span className={styles.detailLabelKicker}>Candidates</span>
            <span className={styles.detailLabelName}>{row.recruiter}</span>
          </span>
          {state?.status === 'success' && (
            <span className={styles.detailLabelMore}>
              {state.data!.length} candidates &middot; {row.selected} selected
            </span>
          )}
        </div>
        {state?.status === 'loading' && <RowDetailsSkeleton />}
        {state?.status === 'error' && <p className={styles.detailError}>{state.error}</p>}
        {state?.status === 'success' && state.data!.length === 0 && (
          <p className={styles.detailEmpty}>No candidates for this recruiter in the selected period.</p>
        )}
        {state?.status === 'success' && state.data!.length > 0 && (
          <div className={styles.detailScroll}>
            <table className={styles.detailTable}>
              <thead>
                <tr>
                  <th title={INFO.candidate}>Candidate</th>
                  <th title={INFO.skill}>Skill</th>
                  <th title={INFO.candidateInterviews}>Interviews</th>
                  <th title={INFO.lastInterview}>Last interview</th>
                  <th title={INFO.roundResult}>R1</th>
                  <th title={INFO.roundResult}>R2</th>
                  <th title={INFO.roundResult}>TechEd</th>
                  <th title={INFO.finalOutcome}>Final outcome</th>
                  <th title={INFO.flags}>Flags</th>
                </tr>
              </thead>
              <tbody>
                {state.data!.map((c) => (
                  <tr key={c.candidate}>
                    <td>
                      {c.candidateName ? (
                        <span className={recruiterStyles.candidateCell}>
                          <span>{c.candidateName}</span>
                          <span className={recruiterStyles.candidateEmail}>{c.candidate}</span>
                        </span>
                      ) : (
                        c.candidate
                      )}
                    </td>
                    <td>
                      {c.skills.length > 0
                        ? c.skills.map((s) => (
                            <span key={s} className={styles.skillMini}>
                              {s}
                            </span>
                          ))
                        : '—'}
                    </td>
                    <td className={styles.mono}>{c.interviews}</td>
                    <td className={styles.mono}>{c.lastInterviewDate ?? '—'}</td>
                    <td>
                      <RoundResult result={c.r1Result} />
                    </td>
                    <td>
                      <RoundResult result={c.r2Result} />
                    </td>
                    <td>
                      <RoundResult result={c.techEdResult} />
                    </td>
                    <td>
                      <FinalOutcomeCell candidate={c} />
                    </td>
                    <td>
                      {c.recruiterMismatch ? (
                        <span
                          className={recruiterStyles.flag}
                          title="At least one interview was scheduled by someone other than this candidate's R1 recruiter"
                        >
                          Recruiter mismatch
                        </span>
                      ) : (
                        <span className={styles.nextGateNil}>—</span>
                      )}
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

function FullWidthRenderer(props: CustomCellRendererProps<GridRow>) {
  if (!props.data) return null;
  if (props.data.kind === 'funnel') return <FunnelFullWidthRenderer {...props} />;
  if (props.data.kind === 'candidates') return <CandidatesFullWidthRenderer {...props} />;
  return null;
}

/** Heights are estimated from content shape, as in ResultsGrid (ag-Grid Community can't measure full-width rows). */
const CHROME = 64; // detailLabel row + detailInner vertical padding
const TABLE_HEADER = 30;
const ROW_H = 33;

function estimateFunnelHeight(): number {
  const NOTES = 28;
  return CHROME + TABLE_HEADER + 4 * ROW_H + 2 + NOTES;
}

function estimateCandidatesHeight(state: CandidatesState | undefined): number {
  if (!state || state.status === 'loading') return CHROME + 50;
  if (state.status === 'error') return CHROME + 22;
  const count = state.data?.length ?? 0;
  if (count === 0) return CHROME + 22;
  return CHROME + Math.min(220, TABLE_HEADER + count * ROW_H) + 2;
}

interface SortableHeaderExtraParams {
  sortKeyName: string;
  activeSortKey: string | null;
  sortDir: SortDirection;
  onSort: (key: string) => void;
  align?: 'left' | 'center';
  /** Full column name and definition, on hover — the labels are short so 11 columns fit. */
  title?: string;
}

/** Same markup and classes as ResultsGrid's sortable header, plus an optional hover title. */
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

const defaultColDef: ColDef<GridRow> = {
  resizable: false,
  sortable: false,
  suppressMovable: true,
  suppressHeaderMenuButton: true,
};

export interface RecruiterGridProps {
  rows: RecruiterRowResponse[] | null;
  loading: boolean;
  error: string | null;
  period: PeriodSelection;
  /** Whether pending candidates count in Conversion Rate — only used to label the funnel's Final line. */
  includePending: boolean;
  /** User-defined columns for this tab, built in the Ratio Guide against the recruiter variables. */
  customColumns: CustomRatioColumn[];
  onOpenRatioGuide: () => void;
  onOpenCustomColumns: () => void;
}

export function RecruiterGrid({
  rows,
  loading,
  error,
  period,
  includePending,
  customColumns,
  onOpenRatioGuide,
  onOpenCustomColumns,
}: RecruiterGridProps) {
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [candidatesCache, setCandidatesCache] = useState<Record<string, CandidatesState>>({});
  const [sort, setSort] = useState<{ key: string | null; dir: SortDirection }>({ key: null, dir: 'asc' });
  const { key: sortKey, dir: sortDir } = sort;
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const gridApiRef = useRef<GridApi<GridRow> | null>(null);

  // One updater for key and direction — see the matching note in ResultsGrid: a setSortDir call
  // nested inside the setSortKey updater toggles twice under StrictMode and cancels itself out.
  const handleSort = useCallback((key: string) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    );
    setPage(1);
  }, []);

  // New data (period, upload, pending toggle) resets paging and expansion, as in ResultsGrid.
  useEffect(() => {
    setPage(1);
    setExpandedRowKeys(new Set());
    setCandidatesCache({});
  }, [rows]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery]);

  const loadCandidates = useCallback(
    async (rowKey: string, row: RecruiterRowResponse) => {
      setCandidatesCache((prev) => ({ ...prev, [rowKey]: { status: 'loading' } }));
      try {
        const { from, to } = periodToRange(period);
        const data = await fetchRecruiterCandidates({ recruiter: row.recruiter, from, to });
        setCandidatesCache((prev) => ({ ...prev, [rowKey]: { status: 'success', data } }));
      } catch (err) {
        setCandidatesCache((prev) => ({
          ...prev,
          [rowKey]: {
            status: 'error',
            error: err instanceof ApiError ? err.message : 'Unexpected error while loading candidates.',
          },
        }));
      }
    },
    [period]
  );

  // Reads current state from the render closure rather than a setState updater, as ResultsGrid
  // does, so Strict Mode's double-invoked updaters can't double-fetch.
  const toggleRowExpansion = (rowKey: string, row: RecruiterRowResponse) => {
    const opening = !expandedRowKeys.has(rowKey);
    setExpandedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
    if (opening && (!candidatesCache[rowKey] || candidatesCache[rowKey].status === 'error')) {
      void loadCandidates(rowKey, row);
    }
  };

  const filteredRows = useMemo(() => {
    if (!rows) return null;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) => row.recruiter.toLowerCase().includes(query));
  }, [rows, searchQuery]);

  // Backend order by default (most candidates first). Unassigned always stays last.
  const sortedRows = useMemo(() => {
    if (!filteredRows) return null;
    if (!sortKey) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      if (a.unassigned !== b.unassigned) return a.unassigned ? 1 : -1;
      return compareSortValues(
        getSortValue(a, sortKey, customColumns),
        getSortValue(b, sortKey, customColumns),
        sortDir
      );
    });
  }, [filteredRows, sortKey, sortDir, customColumns]);

  const totalPages = sortedRows ? Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE)) : 1;
  const rangeStart = sortedRows && sortedRows.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = sortedRows ? Math.min(page * PAGE_SIZE, sortedRows.length) : 0;
  const pagedRows = useMemo(
    () => (sortedRows ? sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : []),
    [sortedRows, page]
  );

  // Pre-sliced pages with the expansion rows spliced in — the same approach as ResultsGrid, so an
  // expanded recruiter's sub-rows never split across a page boundary.
  const rowData = useMemo<GridRow[]>(() => {
    const out: GridRow[] = [];
    for (const row of pagedRows) {
      const rowKey = `recruiter:${row.recruiter}`;
      out.push({ kind: 'data', rowKey, row });
      if (!expandedRowKeys.has(rowKey)) continue;
      out.push({ kind: 'funnel', rowKey: `${rowKey}::funnel`, parentRow: row });
      out.push({ kind: 'candidates', rowKey: `${rowKey}::candidates`, parentRow: row, state: candidatesCache[rowKey] });
    }
    return out;
  }, [pagedRows, expandedRowKeys, candidatesCache]);

  useEffect(() => {
    gridApiRef.current?.resetRowHeights();
  }, [rowData]);

  const getRowId = useCallback((params: GetRowIdParams<GridRow>) => {
    const d = params.data;
    return d.kind === 'data' ? `data:${d.rowKey}` : d.rowKey;
  }, []);

  const isFullWidthRow = useCallback((params: IsFullWidthRowParams<GridRow>) => {
    const kind = params.rowNode.data?.kind;
    return kind === 'funnel' || kind === 'candidates';
  }, []);

  const getRowHeight = useCallback((params: RowHeightParams<GridRow>) => {
    const data = params.data;
    if (!data) return undefined;
    if (data.kind === 'funnel') return estimateFunnelHeight();
    if (data.kind === 'candidates') return estimateCandidatesHeight(data.state);
    return undefined;
  }, []);

  const onRowClicked = (event: RowClickedEvent<GridRow>) => {
    const data = event.data;
    if (!data || data.kind !== 'data') return;
    toggleRowExpansion(data.rowKey, data.row);
  };

  const onGridReady = useCallback((event: GridReadyEvent<GridRow>) => {
    gridApiRef.current = event.api;
  }, []);

  const context = useMemo<GridContext>(() => ({ expandedRowKeys, includePending }), [expandedRowKeys, includePending]);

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

    // Seven columns, the same count as the Results grid, so the table fits a normal desktop width
    // without sideways scrolling. R2 Clear, TechEd Clear, Selected and Pending were columns until
    // 22 Dec 2026; they are in the row's funnel breakdown, Selected and Pending also in the
    // Conversion tooltip, and any of them can be put back as a custom ratio column.
    const countCol = (
      colId: string,
      label: string,
      title: string,
      pick: (row: RecruiterRowResponse) => string | number,
      tooltip?: (row: RecruiterRowResponse, ctx: GridContext) => string
    ): ColDef<GridRow> => ({
      colId,
      ...sortableHeader(label, colId, 'center', title),
      flex: 1,
      minWidth: headerMinWidth(label),
      valueGetter: (p) => {
        const row = dataRowOf(p);
        return row ? pick(row) : '';
      },
      ...(tooltip
        ? {
            tooltipValueGetter: (p) => {
              const row = dataRowOf(p);
              return row ? tooltip(row, contextOf(p)) : '';
            },
          }
        : {}),
    });

    return [
      {
        colId: 'expander',
        headerName: '',
        width: 44,
        minWidth: 44,
        maxWidth: 44,
        cellClass: styles.expanderCell,
        // Same padding collapse as ResultsGrid, so the 12px chevron isn't clipped to an ellipsis.
        cellStyle: { paddingLeft: 4, paddingRight: 4 },
        cellRenderer: ExpanderCellRenderer,
      },
      {
        colId: 'recruiter',
        ...sortableHeader('Recruiter', 'recruiter', 'left', INFO.recruiter),
        flex: 1.6,
        minWidth: 170,
        cellRenderer: RecruiterNameCellRenderer,
      },
      countCol('candidates', 'Candidates', INFO.candidates, (r) => r.candidates),
      countCol(
        'interviews',
        'Interviews',
        INFO.interviews,
        (r) => r.interviews,
        (r) => `R1 ${r.r1Interviews} · R2 ${r.r2Interviews} · TechEd ${r.techEdInterviews}`
      ),
      countCol(
        'r1',
        'R1 Clear Rate',
        INFO.r1Clear,
        (r) => pct(r.r1ClearRatePct),
        (r) => ofLabel(r.r1Cleared, r.r1Candidates)
      ),
      countCol(
        'conversion',
        'Conversion Rate',
        INFO.conversion,
        (r) => pct(r.conversionRatePct),
        (r, ctx) => {
          const resolved = r.selected + r.rejected + (ctx.includePending ? r.pending : 0);
          return `${r.selected} of ${resolved} selected · ${r.rejected} rejected · ${r.pending} pending`;
        }
      ),
      countCol(
        'perhire',
        'Interviews per Hire',
        INFO.interviewsPerHire,
        (r) => perHire(r.interviewsPerHire),
        (r) =>
          r.selected > 0
            ? `${r.interviews} interview${r.interviews === 1 ? '' : 's'} ÷ ${r.selected} selected`
            : 'Nobody selected in this period'
      ),
      countCol(
        'dropoff',
        'Top Drop-off',
        INFO.dropOff,
        (r) => (r.topDropOff ? ROUND_LABEL[r.topDropOff] : '—'),
        (r) => `Rejected at R1 ${r.rejectedAtR1} · R2 ${r.rejectedAtR2} · TechEd ${r.rejectedAtTechEd}`
      ),
      ...customColumns.map<ColDef<GridRow>>((col) => ({
        colId: `custom:${col.id}`,
        ...sortableHeader(col.name, `custom:${col.id}`, 'center', `Custom ratio: ${col.formula}`),
        flex: 1,
        minWidth: Math.max(140, headerMinWidth(col.name)),
        valueGetter: (p) => {
          const row = dataRowOf(p);
          if (!row) return '';
          const vars = rowToFormulaVars(row);
          if (formulaReferencesNullVar(col.formula, vars)) return '—';
          const value = evaluateFormula(col.formula, vars);
          return value !== null ? `${value.toFixed(col.decimals)}${col.suffix}` : '—';
        },
      })),
    ];
  }, [sortKey, sortDir, handleSort, customColumns]);

  return (
    <section className={styles.tableContainer}>
      <div className={styles.tableHeader}>
        <div>
          <h2 className={styles.tableTitle}>Recruiter Funnel &amp; Conversion</h2>
          <p className={styles.tableSubtitle}>
            {rows
              ? searchQuery.trim()
                ? `Showing ${filteredRows?.length ?? 0} of ${rows.length} recruiter${rows.length === 1 ? '' : 's'} matching "${searchQuery.trim()}".`
                : `Showing ${rows.length} recruiter${rows.length === 1 ? '' : 's'}, ${periodLabel(period)}. Each candidate is credited to the recruiter on their R1.`
              : 'Upload an Excel workbook above and ingest it to see recruiter analytics here.'}
          </p>
        </div>
        <div className={styles.tableHeaderActions}>
          {rows && rows.length > 0 && (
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
                placeholder="Search recruiter…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search recruiters"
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

      <div className={styles.tableWrapper}>
        {loading && <p className={styles.tableEmptyState}>Loading recruiter stats…</p>}
        {!loading && error && <p className={`${styles.tableEmptyState} ${styles.tableEmptyStateError}`}>{error}</p>}
        {!loading && !error && !rows && (
          <p className={styles.tableEmptyState}>
            No data yet. Switch to Excel Upload above and ingest a file to populate this table.
          </p>
        )}
        {!loading && !error && rows && rows.length === 0 && (
          <p className={styles.tableEmptyState}>No recruiters have candidates in the selected time period.</p>
        )}
        {!loading && !error && rows && rows.length > 0 && filteredRows && filteredRows.length === 0 && (
          <p className={styles.tableEmptyState}>
            No recruiters match "{searchQuery.trim()}".{' '}
            <button type="button" className={styles.searchClearInline} onClick={() => setSearchQuery('')}>
              Clear search
            </button>
          </p>
        )}
        {!loading && !error && filteredRows && filteredRows.length > 0 && (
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
              tooltipShowDelay={300}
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
    </section>
  );
}

export default RecruiterGrid;
