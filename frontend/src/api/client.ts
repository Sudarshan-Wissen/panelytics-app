import type { AggregatedRowResponse, PendingCandidateResponse, StatsQuery } from "./types";
import { FIXTURE_PENDING, FIXTURE_STATS } from "./fixtures";

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8080";

export class ApiUnavailableError extends Error {}

async function safeFetch<T>(path: string, fixture: T): Promise<{ data: T; isFixture: boolean }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new ApiUnavailableError(`${path} returned ${res.status}`);
    return { data: (await res.json()) as T, isFixture: false };
  } catch {
    // Backend not reachable (e.g. this sandbox, or a fresh clone before
    // `mvn spring-boot:run`). Fall back to fixture data so the UI is
    // demonstrable standalone — the banner in App.tsx makes this visible
    // rather than silently pretending it's live.
    return { data: fixture, isFixture: true };
  }
}

export function fetchStats(query: StatsQuery) {
  const params = new URLSearchParams();
  params.set("groupBy", query.groupBy.join(","));
  if (query.period) params.set("period", query.period);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  params.set("includePending", String(query.includePending));
  return safeFetch<AggregatedRowResponse[]>(`/api/stats?${params.toString()}`, FIXTURE_STATS);
}

export function fetchPending() {
  return safeFetch<PendingCandidateResponse[]>(`/api/pending`, FIXTURE_PENDING);
}
