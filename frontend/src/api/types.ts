/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/UploadResponse.java */
export interface UploadResponse {
  batchId: number;
  rowsIngested: number;
  rowsExcluded: number;
  message: string;
}

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/AggregatedRowResponse.java.
 *
 * `name`/`email` are null unless PANELIST is part of the `groupBy` request (same rule as
 * `round`/`director`) — see PanelistIdentityResolver on the backend for how `name` is derived
 * when the source data has no separate panelist-name column.
 *
 * `interviewSets` is the raw skill/Interview-Set-Name value(s) behind this row — always
 * populated regardless of grouping, and what must be sent back as the `interviewSets` filter
 * on the row-expansion drill-down (see `fetchRowDetails`). `skills` is the same values mapped
 * to a friendlier display name (see SkillDisplayNameMapper) — a list, since one row can span
 * more than one skill (grouped by Panelist alone, or one Interview Set Name that itself names
 * more than one skill, e.g. "Power Apps and Power BI").
 *
 * `rounds` is the same idea for `round`: every distinct round this row's interviews actually
 * span, always populated — e.g. a Panelist-grouped row that only ever did R1 reports `["R1"]`,
 * not every round in the pipeline. `r1`/`r2`/`techEd` break the row down per round regardless
 * of grouping — see `RoundStats`.
 */
export interface AggregatedRowResponse {
  name: string | null;
  email: string | null;
  skills: string[];
  interviewSets: string[];
  round: string | null;
  rounds: string[];
  director: string | null;
  interviews: number;
  passes: number;
  clearedR2: number | null;
  clearedTechEd: number | null;
  passRatePct: number;
  downstreamRejectRatePct: number | null;
  hitRatioPct: number | null;
  selectedCount: number;
  rejectedCount: number;
  pendingCount: number;
  r1: RoundStats;
  r2: RoundStats;
  techEd: RoundStats;
}

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/RoundStatsResponse.java — one
 * round's slice of an AggregatedRowResponse. Always present (interviews:0 means this row simply
 * has no interviews at that round). `statusCounts` is the raw result label -> count behind
 * selectedCount/rejectedCount, e.g. `{ HIRE: 5, MUST_HIRE: 2, REJECT: 3, KNOWLEDGE_GAP: 1 }` for
 * R1/R2, or `{ SELECTED: 2, REJECTED: 1, KNOWLEDGE_GAP: 1 }` for TechEd.
 */
export interface RoundStats {
  interviews: number;
  selectedCount: number;
  rejectedCount: number;
  statusCounts: Record<string, number>;
}

export type GroupDimension = 'PANELIST' | 'SKILL' | 'ROUND' | 'DIRECTOR';

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/domain/model/NextGateStatus.java.
 * NA = this panelist didn't select the candidate here, so there's no next gate (render "—").
 * PENDING = selected here, but the next round hasn't happened/been ingested yet (render "…").
 */
export type NextGateStatus = 'CLEARED' | 'NOT_CLEARED' | 'PENDING' | 'NA';

/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/InterviewDetailResponse.java — the row-expansion drill-down list. */
export interface InterviewDetailResponse {
  candidate: string;
  skill: string;
  skills: string[];
  round: string;
  interviewDate: string | null;
  outcome: 'PASS' | 'FAIL';
  nextGateStatus: NextGateStatus;
}
