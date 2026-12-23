import type {
  AggregatedRowResponse,
  CurrentWorkbookResponse,
  GroupDimension,
  InterviewDetailResponse,
  PendingCandidateResponse,
  RecruiterCandidateResponse,
  RecruiterRowResponse,
  UploadResponse,
} from './types';

// Same origin by default: the packaged app serves the API and the frontend together, and in
// development Vite proxies /api to the backend (vite.config.ts). Set VITE_API_BASE only when
// the API lives on another origin (the backend must then list this origin in
// PANELYTICS_CORS_ALLOWED_ORIGINS).
const API_BASE = import.meta.env.VITE_API_BASE ?? '';

export class ApiError extends Error {}

export interface CurrentUser {
  username: string;
}

/** Mirrors AuthController.AuthConfigResponse — public settings the login page reads before sign-in. */
export interface AuthConfig {
  registrationEnabled: boolean;
  allowedEmailDomain: string;
  minPasswordLength: number;
}

/** Called whenever the API answers 401 — the auth provider uses it to drop back to the login page. */
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function readCookie(name: string): string | null {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

/** Sends the session cookie, and on writes the CSRF token Spring Security expects (X-XSRF-TOKEN, read from the XSRF-TOKEN cookie). */
async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (method !== 'GET' && method !== 'HEAD') {
    const token = readCookie('XSRF-TOKEN');
    if (token) headers.set('X-XSRF-TOKEN', token);
  }
  try {
    return await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(
      `Could not reach the Panelytics API${API_BASE ? ` at ${API_BASE}` : ''}. Check that the backend is running.`
    );
  }
}

/** send() for data endpoints: a 401 means the session ended, so the app returns to sign-in. */
async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const response = await send(path, init);
  if (response.status === 401) {
    unauthorizedHandler?.();
    throw new ApiError('Your session has expired. Please sign in again.');
  }
  return response;
}

/** The backend's error body is either {"message": "..."} or plain text. */
async function errorMessage(response: Response, fallback: string): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === 'string' && parsed.message) return parsed.message;
  } catch {
    // not JSON — fall through to the raw text
  }
  return text || fallback;
}

/** GETs /api/auth/me — the signed-in user, or null when there is no session. Also sets the XSRF-TOKEN cookie. */
export async function fetchCurrentUser(): Promise<CurrentUser | null> {
  const response = await send('/api/auth/me');
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Checking the session failed with status ${response.status}`));
  }
  return (await response.json()) as CurrentUser;
}

/** POSTs the credentials to /api/auth/login (form-encoded, as Spring Security's form login expects). */
export async function login(username: string, password: string): Promise<CurrentUser> {
  // The first write needs a CSRF token, which the backend hands out on any request.
  if (!readCookie('XSRF-TOKEN')) await fetchCurrentUser();

  const response = await send('/api/auth/login', {
    method: 'POST',
    body: new URLSearchParams({ username, password }),
  });
  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Sign-in failed with status ${response.status}`));
  }
  // Signing in rotates the session and the CSRF token; this re-reads both.
  const user = await fetchCurrentUser();
  if (!user) throw new ApiError('Sign-in did not start a session. Check that cookies are enabled.');
  return user;
}

/** GETs /api/auth/config. Public, so it works before sign-in. */
export async function fetchAuthConfig(): Promise<AuthConfig> {
  const response = await send('/api/auth/config');
  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Loading sign-in settings failed with status ${response.status}`));
  }
  return (await response.json()) as AuthConfig;
}

/** POSTs /api/auth/register. Creates the account but does not sign in — call login() afterwards. */
export async function register(email: string, password: string): Promise<void> {
  if (!readCookie('XSRF-TOKEN')) await fetchCurrentUser();

  const response = await send('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Registration failed with status ${response.status}`));
  }
}

/** POSTs /api/auth/logout. The session is gone afterwards either way, so errors are not surfaced. */
export async function logout(): Promise<void> {
  await send('/api/auth/logout', { method: 'POST' }).catch((err) => {
    if (import.meta.env.DEV) console.warn('[Panelytics] Sign-out request failed', err);
  });
}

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

  const response = await apiFetch(`/api/uploads`, {
      method: 'POST',
      body: formData,
    });

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Upload failed with status ${response.status}`));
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

  const response = await apiFetch(`/api/stats?${params.toString()}`);

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Fetching stats failed with status ${response.status}`));
  }

  return (await response.json()) as AggregatedRowResponse[];
}

export interface RowDetailsQuery {
  from?: string; // ISO date
  to?: string; // ISO date
  /** Pass exactly the dimensions that are non-null on the row being expanded — omit any dimension not part of the current Group By. */
  panelist?: string | null; // the row's `email`, or its `name` when `email` is null (a non-email panelist value) — see AggregatedRowResponse
  interviewSets?: string[] | null; // the row's `interviewSets` (raw values) — replaces the old single `skill` filter
  round?: string | null;
}

/** GETs /api/stats/rows — the individual interviews behind one aggregated row (row-expansion drill-down, docs/archive/VERDICT_TABLE_SPEC.md §2). */
export async function fetchRowDetails(query: RowDetailsQuery): Promise<InterviewDetailResponse[]> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.panelist) params.set('panelist', query.panelist);
  if (query.interviewSets) {
    for (const s of query.interviewSets) params.append('interviewSet', s);
  }
  if (query.round) params.set('round', query.round);

  const response = await apiFetch(`/api/stats/rows?${params.toString()}`);

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Fetching interview details failed with status ${response.status}`));
  }

  return (await response.json()) as InterviewDetailResponse[];
}

export interface PendingQuery {
  from?: string; // ISO date
  to?: string; // ISO date
}

/** GETs /api/pending — candidates with no final outcome yet, longest wait first (the Pending tab). */
/** GETs /api/uploads/current — the workbook the dashboard is showing, or null when none is loaded (204). */
export async function fetchCurrentWorkbook(): Promise<CurrentWorkbookResponse | null> {
  const response = await apiFetch('/api/uploads/current');
  if (response.status === 204) return null;
  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Checking the loaded workbook failed with status ${response.status}`));
  }
  return (await response.json()) as CurrentWorkbookResponse;
}

export async function fetchPending(query: PendingQuery): Promise<PendingCandidateResponse[]> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);

  const response = await apiFetch(`/api/pending?${params.toString()}`);

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Fetching pending candidates failed with status ${response.status}`));
  }

  return (await response.json()) as PendingCandidateResponse[];
}

export interface RecruiterStatsQuery {
  from?: string; // ISO date
  to?: string; // ISO date
  includePending?: boolean;
}

/** GETs /api/recruiters/stats — one row per recruiter for the period (the Recruiters tab). */
export async function fetchRecruiterStats(query: RecruiterStatsQuery): Promise<RecruiterRowResponse[]> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.includePending !== undefined) params.set('includePending', String(query.includePending));

  const response = await apiFetch(`/api/recruiters/stats?${params.toString()}`);

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Fetching recruiter stats failed with status ${response.status}`));
  }

  return (await response.json()) as RecruiterRowResponse[];
}

export interface RecruiterCandidatesQuery {
  /** The row's `recruiter` value, or "Unassigned". */
  recruiter: string;
  from?: string; // ISO date
  to?: string; // ISO date
}

/** GETs /api/recruiters/candidates — the candidates behind one recruiter row (row expansion). */
export async function fetchRecruiterCandidates(query: RecruiterCandidatesQuery): Promise<RecruiterCandidateResponse[]> {
  const params = new URLSearchParams({ recruiter: query.recruiter });
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);

  const response = await apiFetch(`/api/recruiters/candidates?${params.toString()}`);

  if (!response.ok) {
    throw new ApiError(await errorMessage(response, `Fetching the recruiter's candidates failed with status ${response.status}`));
  }

  return (await response.json()) as RecruiterCandidateResponse[];
}
