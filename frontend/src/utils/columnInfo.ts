/**
 * Hover text for every column heading on the dashboard: the ag-Grid tables (Panel Stats,
 * Recruiter Stats) and the plain tables inside their row expansions and on the Pending tab.
 *
 * One place, so the same heading reads the same in every table that shows it. Each line is the
 * definition from docs/FUNCTIONAL_SPEC.md in a sentence; the Ratio Guide has the long form. Keep it
 * to what the number is and how it is counted: no judgement about the panel or recruiter, and no
 * pronouns for people.
 */

/** Panel Stats: main grid columns across the four Group By views, and their expansions. */
export const PANEL_COLUMN_INFO = {
  panelist: 'The interviewer, named from their email address',
  skills: 'Every skill this panelist interviewed for in the period',
  rounds: 'The rounds this panelist took in the period: R1, R2 and/or TechEd',
  interviews: 'Interviews in the period. Results marked NA are left out',
  passRate: 'Pass Rate: Passes ÷ Interviews. The share of interviews passed, at the panel’s own round',
  deviation:
    'Pass Rate − PRMedian, in percentage points. Negative: passes fewer candidates than peers in the same round. Positive: passes more. A row spanning several rounds averages them, weighted by interviews',
  selected: 'Of the candidates passed in this row, how many were finally selected',
  hitRatio:
    'Hit Ratio: Selected ÷ (Selected + Rejected), over the candidates passed in this row. Pending candidates join the denominator when "Include pending in Hit Ratio" is on',
  panelScore:
    '0–100 summary of Hit Ratio, PRMedian calibration, cleared next round and sample size. Click a score to see its breakdown',
  skill: 'The skill from the Interview Set Name, with the round marker removed',
  panels: 'Distinct panelists who interviewed in this row',
  interviewsPerPanel: 'Interviews ÷ Panels: the average load on each panel for this skill',
  round: 'Interview round: R1, R2 or TechEd',
  roundGroup: 'Interview round. Expand a round to see its skills',
  pass: 'Interviews marked Select: HIRE or MUST_HIRE at R1/R2, Selected at TechEd',
  reject: 'Interviews marked Reject or Knowledge Gap',
  director: 'The director the panelists report to. "Unassigned" until the director mapping is available',
  panelsBySkill: 'How many of this director’s panelists interviewed for each skill',
  candidate: 'Candidate email',
  interviewDate: 'Date of the interview',
  outcome: 'This panel’s decision in this interview',
  nextGate:
    'Whether the candidate cleared the next gate: R2 after an R1 pass, TechEd after an R2 pass, the final offer after a TechEd pass. "—" when this panel did not pass the candidate',
} as const;

/** Recruiter Stats: main grid columns and the two tables in a row expansion. */
export const RECRUITER_COLUMN_INFO = {
  recruiter: 'The recruiter in "Scheduled By" on each candidate’s earliest R1. Unassigned is always listed last',
  candidates: 'Distinct candidates credited to this recruiter with an interview in the period',
  interviews: 'R1, R2 and TechEd interviews of those candidates in the period. Hover a cell for the split',
  r1Clear: 'R1 Clear Rate: candidates who passed R1 ÷ candidates with an R1 result. A fail in any R1 interview counts as a fail',
  conversion:
    'Conversion Rate: Selected ÷ (Selected + Rejected). Pending candidates join the denominator when "Include pending in Conversion Rate" is on. Hover a cell for the counts',
  interviewsPerHire:
    'Interviews per Hire: Interviews ÷ Selected. The panel interviews this recruiter’s candidates took in the period, rejected and pending candidates included, for each one finally selected',
  dropOff: 'Top drop-off: the round where most of this recruiter’s rejected candidates failed. Ties go to the earlier round',
  stage: 'Interview round, then the final outcome',
  stageCandidates: 'Candidates with a result at this stage. On the Final row: candidates with a final outcome',
  stageCleared: 'Of those, how many passed. On the Final row: how many were selected',
  stageRejected: 'Of those, how many failed. On the Final row: how many were rejected',
  stageClearRate: 'Cleared ÷ Candidates. On the Final row: Conversion Rate',
  candidate: 'Candidate name and email',
  skill: 'Skills the candidate interviewed for',
  candidateInterviews: 'This candidate’s interviews in the period',
  lastInterview: 'Date of this candidate’s latest interview in the period',
  roundResult: 'Result in this round. A fail in any interview of the round counts as a fail; "—" when the candidate has no result in it',
  finalOutcome: 'Selected, Rejected or Pending, by the same rule panel stats use. Hover a cell for the reason',
  flags: 'Recruiter mismatch: at least one interview was scheduled by someone other than this candidate’s recruiter',
} as const;

/** Pending Candidates tab. */
export const PENDING_COLUMN_INFO = {
  candidate: 'Candidate name and email',
  skill: 'The skill the candidate interviewed for',
  lastRoundPassed: 'The latest round the candidate passed: R1 or R2',
  panelist: 'The panelist who passed the candidate in that round',
  daysWaiting: 'Days since that interview',
  reason: 'What the candidate is waiting for',
} as const;
