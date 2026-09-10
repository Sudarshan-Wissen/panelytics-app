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

const SAMPLE_VARS: CustomRatioVars = {
  Interviews: 10,
  Passes: 6,
  Fails: 4,
  ClearedR2: 5,
  ClearedTechEd: 3,
  Selected: 4,
  Rejected: 2,
  Pending: 1,
  PassRate: 60,
  DownstreamRejectRate: 33.3,
  HitRatio: 66.7,
  SelectionRate: 40,
  SRMean: 45,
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

/** Returns an error message if `expr` isn't a usable formula, or null if it's fine to add. */
export function validateFormula(expr: string): string | null {
  const trimmed = expr.trim();
  if (!trimmed) return 'Enter a formula.';
  if (!ALLOWED_CHARS.test(trimmed)) {
    return 'Formula can only use the listed variables, numbers, and math operators.';
  }
  if (BLOCKLIST.test(trimmed)) {
    return "That formula isn't allowed. Stick to arithmetic on the listed variables.";
  }
  if (evaluateFormula(trimmed, SAMPLE_VARS) === null) {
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
