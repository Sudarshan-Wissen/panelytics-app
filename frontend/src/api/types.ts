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
