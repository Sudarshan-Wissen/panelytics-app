// Mirrors the backend's DTOs exactly (panelytics-backend/src/main/java/com/wissen/panelytics/api/dto).
// Keeping these hand-in-sync is a known v1 tradeoff — worth generating
// from an OpenAPI spec once the API surface stops changing weekly.

export type Round = "R1" | "R2" | "TECHED";

export interface AggregatedRowResponse {
  panelist: string | null;
  skill: string | null;
  round: Round | null;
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

export interface PendingCandidateResponse {
  candidate: string;
  candidateName: string;
  panelist: string;
  skill: string;
  basis: string;
  comments: string;
}

export type GroupDimension = "PANELIST" | "SKILL" | "ROUND" | "DIRECTOR";

export interface StatsQuery {
  groupBy: GroupDimension[];
  period?: "YTD" | "QTD" | "YTY";
  from?: string;
  to?: string;
  includePending: boolean;
}
