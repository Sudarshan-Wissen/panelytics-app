import type { AggregatedRowResponse, GroupDimension, UploadResponse } from './types';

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
  uploadedBy?: string
): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('r1r2Sheet', r1r2Sheet);
  if (techEdSheet.trim()) {
    formData.append('techEdSheet', techEdSheet.trim());
  }
  if (uploadedBy) {
    formData.append('uploadedBy', uploadedBy);
  }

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
  groupBy: GroupDimension;
  from?: string; // ISO date
  to?: string; // ISO date
  includePending?: boolean;
}

/** GETs /api/stats — the funnel table / Group By view, at whatever grouping granularity is requested. */
export async function fetchStats(query: StatsQuery): Promise<AggregatedRowResponse[]> {
  const params = new URLSearchParams({ groupBy: query.groupBy });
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
