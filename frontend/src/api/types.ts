/** Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/UploadResponse.java */
export interface UploadResponse {
  batchId: number;
  rowsIngested: number;
  rowsExcluded: number;
  message: string;
}

/**
 * Mirrors backend/src/main/java/com/wissen/panelytics/api/dto/AggregatedRowResponse.java.
 * Fields for dimensions not included in the `groupBy` request come back null
 * (e.g. `round` is null when grouping by PANELIST alone).
 */
export interface AggregatedRowResponse {
  panelist: string | null;
  skill: string | null;
  round: string | null;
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
  round: string;
  interviewDate: string | null;
  outcome: 'PASS' | 'FAIL';
  nextGateStatus: NextGateStatus;
}
