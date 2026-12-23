/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/UploadResponse.java */
export interface UploadResponse {
  batchId: number;
  rowsIngested: number;
  rowsExcluded: number;
  message: string;
  /** ISO dates spanning the uploaded file's interviews (null when none had a date). */
  earliestInterviewDate: string | null;
  latestInterviewDate: string | null;
}

/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/CurrentWorkbookResponse.java */
export interface CurrentWorkbookResponse {
  filename: string;
  rowCount: number;
  /** True for the startup sample workbook, until a user uploads their own file. */
  defaultWorkbook: boolean;
  earliestInterviewDate: string | null;
  latestInterviewDate: string | null;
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
 *
 * `passRatePct`, `deviationPp`, `prMedianPct` and `verdict` (the Panel Score) are computed by the
 * backend (docs/FUNCTIONAL_SPEC.md, Ratios and metrics / Panel Score). `deviationPp` is the interview-weighted
 * average of the row's per-round deviations from each round's PRMedian; `prMedianPct` is the
 * matching weighted PRMedian. `panelCount` / `panelsBySkill` are distinct panelists overall and per
 * display skill — the capacity figures for Group By Skill and Director.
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
  deviationPp: number | null;
  prMedianPct: number | null;
  verdict: VerdictResponse;
  panelCount: number;
  panelsBySkill: Record<string, number>;
}

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/VerdictResponse.java. How much data
 * the Panel Score rests on — a statement about the data, never a label for the panel. There is
 * deliberately no Good/OK/Bad value here (product decision, 16 Dec 2026).
 */
export type ScoreStatus = 'SCORED' | 'LOW_SAMPLE' | 'INSUFFICIENT_DATA';

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/VerdictResponse.java — the 0–100
 * Panel Score and its four inputs (each 0–100, null when the row has nothing to compute it from).
 * `provisional` = a score exists but it rests on fewer than 5 interviews.
 */
export interface VerdictResponse {
  score: number | null;
  status: ScoreStatus;
  provisional: boolean;
  hitRatio: number | null;
  calibration: number | null;
  downstream: number | null;
  sample: number;
}

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/RoundStatsResponse.java — one
 * round's slice of an AggregatedRowResponse, i.e. one line of the Round breakdown. Always present
 * (interviews:0 means this row simply has no interviews at that round). `selected` = of this
 * round's passes, how many candidates finally resolved Selected. `statusCounts` is the raw result
 * label -> count behind passes/rejects, e.g. `{ HIRE: 5, MUST_HIRE: 2, REJECT: 3 }`.
 */
export interface RoundStats {
  interviews: number;
  passes: number;
  rejects: number;
  passRatePct: number | null;
  deviationPp: number | null;
  prMedianPct: number | null;
  selected: number;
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

/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/PendingCandidateResponse.java — one row of the Pending tab. */
export interface PendingCandidateResponse {
  candidate: string;
  candidateName: string;
  panelistName: string | null;
  panelistEmail: string | null;
  skill: string | null;
  skills: string[];
  lastRoundPassed: 'R1' | 'R2' | 'TECHED' | null;
  lastInterviewDate: string | null;
  daysWaiting: number | null;
  basis: string;
  comments: string;
}

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/RecruiterRowResponse.java — one row
 * of the Recruiters tab (docs/PRD_RECRUITER_ANALYSIS.md). Counts are per candidate except the
 * interview counts. Rates are percentages to one decimal, null when the denominator is zero.
 * `joined`/`offerDeclined` are null when the loaded data has no Final Status.
 */
export interface RecruiterRowResponse {
  recruiter: string;
  unassigned: boolean;
  candidates: number;
  interviews: number;
  r1Interviews: number;
  r2Interviews: number;
  techEdInterviews: number;
  r1Candidates: number;
  r1Cleared: number;
  r1ClearRatePct: number | null;
  r2Candidates: number;
  r2Cleared: number;
  r2ClearRatePct: number | null;
  techEdCandidates: number;
  techEdSelected: number;
  techEdClearRatePct: number | null;
  selected: number;
  rejected: number;
  pending: number;
  conversionRatePct: number | null;
  /** Interviews ÷ Selected: a plain ratio, not a percentage. Null when nobody was selected. Not affected by Include pending. */
  interviewsPerHire: number | null;
  /** False when the loaded data carries no TechEd Final Status at all — the five status counts are then zero for want of data. */
  finalStatusAvailable: boolean;
  statusJoined: number;
  statusDroppedAfterSelect: number;
  statusDocumentMismatch: number;
  statusRejected: number;
  statusInProgress: number;
  rejectedAtR1: number;
  rejectedAtR2: number;
  rejectedAtTechEd: number;
  topDropOff: 'R1' | 'R2' | 'TECHED' | null;
  recruiterMismatches: number;
}

/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/RecruiterCandidateResponse.java — one candidate in a Recruiters-tab expansion. */
export interface RecruiterCandidateResponse {
  candidate: string;
  candidateName: string;
  skills: string[];
  interviews: number;
  firstInterviewDate: string | null;
  lastInterviewDate: string | null;
  r1Result: 'PASS' | 'FAIL' | null;
  r2Result: 'PASS' | 'FAIL' | null;
  techEdResult: 'PASS' | 'FAIL' | null;
  finalOutcome: 'SELECTED' | 'REJECTED' | 'PENDING';
  basis: string;
  finalStatus: string;
  recruiterMismatch: boolean;
}
