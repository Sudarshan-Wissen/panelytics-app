import type { AggregatedRowResponse, GroupDimension } from '../api/types';

/**
 * Shared between DashboardPage (filter bar + KPI cards) and ResultsGrid (the ag-Grid-powered
 * table) so neither has to re-derive the other's Group By / Time Period vocabulary.
 */
export type GroupByOption = 'panelist' | 'skill' | 'round' | 'director';

export const GROUP_DIMENSION: Record<GroupByOption, GroupDimension> = {
  panelist: 'PANELIST',
  skill: 'SKILL',
  round: 'ROUND',
  director: 'DIRECTOR',
};

export const GROUP_LABEL: Record<GroupByOption, string> = {
  panelist: 'Panelist',
  skill: 'Skill',
  round: 'Round',
  director: 'Director',
};

/**
 * Time Period options from docs/FUNCTIONAL_SPEC.md (Dashboard behaviour → Controls): Last 30 Days
 * (default), a calendar Month, a calendar Quarter (Q1 = Jan–Mar), or a Custom from/to range.
 */
export type PeriodKind = '30d' | 'month' | 'quarter' | 'custom';

export const PERIOD_KIND_LABEL: Record<PeriodKind, string> = {
  '30d': 'Last 30 Days',
  month: 'Month',
  quarter: 'Quarter',
  custom: 'Custom',
};

export interface PeriodSelection {
  kind: PeriodKind;
  /** 'YYYY-MM' — used when kind is 'month'. */
  month: string;
  /** 'YYYY-Qn' — used when kind is 'quarter'. */
  quarter: string;
  /** 'YYYY-MM-DD' — used when kind is 'custom'. */
  from: string;
  to: string;
}

/** Local calendar date as 'YYYY-MM-DD' — not toISOString(), which shifts to UTC and can land on the wrong day. */
export function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function defaultPeriod(today: Date = new Date()): PeriodSelection {
  const from = new Date(today);
  from.setDate(from.getDate() - 30);
  return {
    kind: '30d',
    month: isoDate(today).slice(0, 7),
    quarter: `${today.getFullYear()}-Q${Math.floor(today.getMonth() / 3) + 1}`,
    from: isoDate(from),
    to: isoDate(today),
  };
}

export function periodToRange(period: PeriodSelection, today: Date = new Date()): { from?: string; to?: string } {
  switch (period.kind) {
    case '30d': {
      const from = new Date(today);
      from.setDate(from.getDate() - 30);
      return { from: isoDate(from), to: isoDate(today) };
    }
    case 'month': {
      const [y, m] = period.month.split('-').map(Number);
      return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) };
    }
    case 'quarter': {
      const [y, q] = period.quarter.split('-Q').map(Number);
      return { from: isoDate(new Date(y, (q - 1) * 3, 1)), to: isoDate(new Date(y, q * 3, 0)) };
    }
    case 'custom':
      return { from: period.from || undefined, to: period.to || undefined };
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Human label for the selected period, e.g. "Last 30 Days", "Sep 2026", "Q3 2026", "1 Jan 2026 – 30 Jun 2026". */
export function periodLabel(period: PeriodSelection): string {
  const day = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
  };
  switch (period.kind) {
    case '30d':
      return 'Last 30 Days';
    case 'month': {
      const [y, m] = period.month.split('-').map(Number);
      return `${MONTHS[m - 1]} ${y}`;
    }
    case 'quarter': {
      const [y, q] = period.quarter.split('-Q');
      return `Q${q} ${y}`;
    }
    case 'custom':
      return period.from && period.to ? `${day(period.from)} – ${day(period.to)}` : 'Custom range';
  }
}

/** The last `count` calendar quarters, newest first, as 'YYYY-Qn'. */
export function recentQuarters(count: number, today: Date = new Date()): string[] {
  const out: string[] = [];
  let y = today.getFullYear();
  let q = Math.floor(today.getMonth() / 3) + 1;
  for (let i = 0; i < count; i++) {
    out.push(`${y}-Q${q}`);
    q -= 1;
    if (q === 0) {
      q = 4;
      y -= 1;
    }
  }
  return out;
}

/** Interview-weighted average of `pick(row)` across `rows`, ignoring rows with no interviews or a null value. */
export function weightedAverage(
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
