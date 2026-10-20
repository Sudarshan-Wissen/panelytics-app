import type {
  AggregatedRowResponse,
  GroupDimension,
  InterviewDetailResponse,
  PendingCandidateResponse,
  UploadResponse,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8080';

export class ApiError extends Error {}

/**
 * POSTs the workbook to /api/uploads. The backend responds 200 even when
 * ingestion itself fails (bad sheet name, etc.) — it reports that via
 * `message`/`rowsIngested`, not an HTTP error status — so callers should
 * check the returned message rather than assuming a resolved promise means
 * success. ApiError is reserved for network failures and non-2xx responses.
 */
export async function uploadWorkbook(
  file: File,
  r1r2Sheet: string,
  techEdSheet: string,
  techedFromZoho: boolean
): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('r1r2Sheet', r1r2Sheet);
  if (techEdSheet.trim()) {
    formData.append('techEdSheet', techEdSheet.trim());
  }
  formData.append('techedFromZoho', String(techedFromZoho));

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/uploads`, {
      method: 'POST',
      body: formData,
    });
  } catch {
    throw new ApiError(
      `Could not reach the Panelytics API at ${API_BASE}. Is the backend running (mvn spring-boot:run)?`
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new ApiError(text || `Upload failed with status ${response.status}`);
  }

  return (await response.json()) as UploadResponse;
}

export interface StatsQuery {
  /** One dimension, or several (e.g. ['PANELIST', 'SKILL']) — sent comma-separated. */
  groupBy: GroupDimension | GroupDimension[];
  from?: string; // ISO date
  to?: string; // ISO date
  includePending?: boolean;
}

/** GETs /api/stats — the funnel table / Group By view, at whatever grouping granularity is requested. */
export async function fetchStats(query: StatsQuery): Promise<AggregatedRowResponse[]> {
  const params = new URLSearchParams({
    groupBy: Array.isArray(query.groupBy) ? query.groupBy.join(',') : query.groupBy,
  });
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.includePending !== undefined) params.set('includePending', String(query.includePending));

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/stats?${params.toString()}`);
  } catch {
    throw new ApiError(
      `Could not reach the Panelytics API at ${API_BASE}. Is the backend running (mvn spring-boot:run)?`
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new ApiError(text || `Fetching stats failed with status ${response.status}`);
  }

  return (await response.json()) as AggregatedRowResponse[];
}

export interface RowDetailsQuery {
  from?: string; // ISO date
  to?: string; // ISO date
  /** Pass exactly the dimensions that are non-null on the row being expanded — omit any dimension not part of the current Group By. */
  panelist?: string | null; // the row's `email`, not `name` — see AggregatedRowResponse
  interviewSets?: string[] | null; // the row's `interviewSets` (raw values) — replaces the old single `skill` filter
  round?: string | null;
}

/** GETs /api/stats/rows — the individual interviews behind one aggregated row (row-expansion drill-down, VERDICT_TABLE_SPEC.md §2). */
export async function fetchRowDetails(query: RowDetailsQuery): Promise<InterviewDetailResponse[]> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.panelist) params.set('panelist', query.panelist);
  if (query.interviewSets) {
    for (const s of query.interviewSets) params.append('interviewSet', s);
  }
  if (query.round) params.set('round', query.round);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/stats/rows?${params.toString()}`);
  } catch {
    throw new ApiError(
      `Could not reach the Panelytics API at ${API_BASE}. Is the backend running (mvn spring-boot:run)?`
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new ApiError(text || `Fetching interview details failed with status ${response.status}`);
  }

  return (await response.json()) as InterviewDetailResponse[];
}

export interface PendingQuery {
  from?: string; // ISO date
  to?: string; // ISO date
}

/** GETs /api/pending — candidates with no final outcome yet, longest wait first (the Pending tab). */
export async function fetchPending(query: PendingQuery): Promise<PendingCandidateResponse[]> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/pending?${params.toString()}`);
  } catch {
    throw new ApiError(
      `Could not reach the Panelytics API at ${API_BASE}. Is the backend running (mvn spring-boot:run)?`
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new ApiError(text || `Fetching pending candidates failed with status ${response.status}`);
  }

  return (await response.json()) as PendingCandidateResponse[];
}
