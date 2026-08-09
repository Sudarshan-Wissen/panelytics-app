// Demo data — the exact same scenario used to smoke-test the backend
// domain core and to visually test the original tool's responsive layout
// earlier in this project. Lets this frontend be previewed and clicked
// through with `npm run dev` even before the Java backend is stood up.
import type { AggregatedRowResponse, PendingCandidateResponse } from "./types";

export const FIXTURE_STATS: AggregatedRowResponse[] = [
  {
    panelist: "Alice Sharma", skill: "Java Revamped", round: "R1", director: "Director A",
    interviews: 6, passes: 5, clearedR2: 0, clearedTechEd: 1,
    passRatePct: 83.3, downstreamRejectRatePct: 80.0, hitRatioPct: 20.0,
    selectedCount: 1, rejectedCount: 4, pendingCount: 0,
  },
  {
    panelist: "Bob Iyer", skill: "Java Revamped", round: "TECHED", director: "Director B",
    interviews: 5, passes: 1, clearedR2: null, clearedTechEd: null,
    passRatePct: 20.0, downstreamRejectRatePct: 0.0, hitRatioPct: 100.0,
    selectedCount: 1, rejectedCount: 0, pendingCount: 0,
  },
  {
    panelist: "Chen Wu", skill: "React Frontend", round: "R1", director: "Director A",
    interviews: 9, passes: 7, clearedR2: 3, clearedTechEd: 2,
    passRatePct: 77.8, downstreamRejectRatePct: 28.6, hitRatioPct: 71.4,
    selectedCount: 5, rejectedCount: 2, pendingCount: 0,
  },
  {
    panelist: "Divya Menon", skill: "Data Engineering", round: "R1", director: "Director B",
    interviews: 4, passes: 4, clearedR2: 1, clearedTechEd: 0,
    passRatePct: 100.0, downstreamRejectRatePct: null, hitRatioPct: null,
    selectedCount: 0, rejectedCount: 0, pendingCount: 4,
  },
];

export const FIXTURE_PENDING: PendingCandidateResponse[] = [
  {
    candidate: "c3@x.com", candidateName: "Priya Nair", panelist: "Divya Menon", skill: "Data Engineering",
    basis: "R1 Select — awaiting R2/TechEd", comments: "No R2 or TechEd data available yet",
  },
  {
    candidate: "c4@x.com", candidateName: "Rahul Verma", panelist: "Divya Menon", skill: "Data Engineering",
    basis: "R1 Select — awaiting R2/TechEd", comments: "No R2 or TechEd data available yet",
  },
];
