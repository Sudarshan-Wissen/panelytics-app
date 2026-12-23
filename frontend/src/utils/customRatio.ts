/**
 * Custom ratio formula engine — ported from panel_hit_ratio_tool.html's
 * evaluateFormula()/validateFormula(). Same safeguards carried over
 * unchanged: an allowlist of arithmetic characters, a blocklist of
 * JS-escape tokens, and a dry-run against sample values before a formula
 * is ever accepted. This runs client-side only, against the user's own
 * already-loaded stats — there is no server round-trip and nothing here
 * is ever rendered as raw HTML.
 */

export interface CustomRatioColumn {
  id: number;
  name: string;
  formula: string;
  decimals: number;
  suffix: string;
}

export type CustomRatioVars = Record<string, number | null>;

const ALLOWED_CHARS = /^[0-9a-zA-Z_+\-*/%.()\s<>=!&|,?:]+$/;
const BLOCKLIST = /constructor|prototype|window|document|eval|Function|import|require|globalThis|=>|;/i;

/**
 * Which table a formula is being written against. The two tabs expose different variables —
 * a panel row has Passes and PRMedian, a recruiter row has Candidates and ConversionRate — so a
 * formula is validated against the sample values for its own scope.
 */
export type CustomRatioScope = 'panel' | 'recruiter';

const PANEL_SAMPLE_VARS: CustomRatioVars = {
  Interviews: 10,
  Passes: 6,
  Rejects: 4,
  ClearedR2: 5,
  ClearedTechEd: 3,
  Selected: 4,
  Rejected: 2,
  Pending: 1,
  PassRate: 60,
  PRMedian: 45,
  Deviation: 15,
  DownstreamRejectRate: 33.3,
  HitRatio: 66.7,
};

/** Mirrors rowToFormulaVars in RecruiterGrid.tsx — keep the two in step. */
const RECRUITER_SAMPLE_VARS: CustomRatioVars = {
  Candidates: 40,
  Interviews: 72,
  R1Interviews: 40,
  R2Interviews: 22,
  TechEdInterviews: 10,
  R1Candidates: 40,
  R1Cleared: 24,
  R1ClearRate: 60,
  R2Candidates: 22,
  R2Cleared: 12,
  R2ClearRate: 54.5,
  TechEdCandidates: 10,
  TechEdSelected: 6,
  TechEdClearRate: 60,
  Selected: 6,
  Rejected: 24,
  Pending: 10,
  ConversionRate: 20,
  InterviewsPerHire: 12,
  Joined: 4,
  DroppedAfterSelect: 1,
  DocumentMismatch: 0,
  StatusRejected: 18,
  InProgress: 7,
  RejectedAtR1: 16,
  RejectedAtR2: 6,
  RejectedAtTechEd: 2,
  Mismatches: 3,
};

export const SAMPLE_VARS_BY_SCOPE: Record<CustomRatioScope, CustomRatioVars> = {
  panel: PANEL_SAMPLE_VARS,
  recruiter: RECRUITER_SAMPLE_VARS,
};

/** Evaluates `expr` as arithmetic over `vars`. Returns null on any error or non-finite result. */
export function evaluateFormula(expr: string, vars: CustomRatioVars): number | null {
  try {
    const argNames = Object.keys(vars);
    const argValues = argNames.map((name) => vars[name]);
    // eslint-disable-next-line no-new-func -- sandboxed to arithmetic via ALLOWED_CHARS/BLOCKLIST above
    const fn = new Function(...argNames, `return (${expr});`);
    const result = fn(...argValues);
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

/**
 * Returns an error message if `expr` isn't a usable formula, or null if it's fine to add.
 * The dry run uses the sample values for `scope`, so a recruiter formula is checked against the
 * recruiter variables rather than the panel ones.
 */
export function validateFormula(expr: string, scope: CustomRatioScope = 'panel'): string | null {
  const trimmed = expr.trim();
  if (!trimmed) return 'Enter a formula.';
  if (!ALLOWED_CHARS.test(trimmed)) {
    return 'Formula can only use the listed variables, numbers, and math operators.';
  }
  if (BLOCKLIST.test(trimmed)) {
    return "That formula isn't allowed. Stick to arithmetic on the listed variables.";
  }
  if (evaluateFormula(trimmed, SAMPLE_VARS_BY_SCOPE[scope]) === null) {
    return "Couldn't evaluate that formula. Check the syntax and variable names.";
  }
  return null;
}

/**
 * True if `expr` references a variable whose value is null for this row
 * (e.g. ClearedR2 when Round isn't part of the current Group By) — in that
 * case the column should show a placeholder rather than let `null` silently
 * coerce to 0 in arithmetic.
 */
export function formulaReferencesNullVar(expr: string, vars: CustomRatioVars): boolean {
  return Object.entries(vars).some(
    ([name, value]) => value === null && new RegExp(`\\b${name}\\b`).test(expr)
  );
}
