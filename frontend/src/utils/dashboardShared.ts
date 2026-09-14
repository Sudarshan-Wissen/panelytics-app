import type { AggregatedRowResponse, GroupDimension } from '../api/types';

/**
 * Shared between DashboardPage (filter bar + KPI cards) and ResultsGrid (the ag-Grid-powered
 * table) so neither has to re-derive the other's Group By / Time Period vocabulary.
 */
export type GroupByOption = 'panelist' | 'skill' | 'round' | 'director';
export type PeriodOption = '30d' | '90d' | 'all';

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

export const PERIOD_LABEL: Record<PeriodOption, string> = {
  '30d': 'Last 30 Days',
  '90d': 'Last Quarter',
  all: 'All Time',
};

export function periodToRange(period: PeriodOption): { from?: string; to?: string } {
  if (period === 'all') return {};
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (period === '30d' ? 30 : 90));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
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
