import { useState } from 'react';
import { validateFormula, type CustomRatioColumn, type CustomRatioScope } from '../../../utils/customRatio';
import styles from './RatioGuideModal.module.css';

interface RatioGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * Which table the guide describes. 'panel' is the Panel Stats tab (and the Home page's
   * read-only usage); 'recruiter' is the Recruiter Stats tab, which has its own metrics and its
   * own variable set.
   */
  scope?: CustomRatioScope;
  /**
   * When provided, the modal also shows the "Add a custom ratio column"
   * builder, wired to the caller's table. Omit both to keep the modal a
   * read-only guide (its Home-page usage has no table to attach columns to).
   */
  customColumns?: CustomRatioColumn[];
  onAddCustomColumn?: (column: Omit<CustomRatioColumn, 'id'>) => void;
  onRemoveCustomColumn?: (id: number) => void;
}

interface FormulaCard {
  name: string;
  expr: string;
  note: string;
}

interface VariableRow {
  name: string;
  desc: string;
}

/**
 * Panel Stats formulas. Every one of these was read back off the backend that computes it
 * (domain/StatsAggregator, domain/PassRateBenchmark, domain/VerdictScorer,
 * domain/FinalOutcomeResolver) on 16 Dec 2026, so the wording matches the arithmetic. If a rule
 * changes there, change it here too — this guide is what users check their numbers against.
 */
const PANEL_FORMULAS: FormulaCard[] = [
  {
    name: 'Pass rate',
    expr: 'Passes ÷ Interviews × 100',
    note: 'Of the interviews behind this row, the share marked Select — HIRE or MUST_HIRE at R1 and R2, Selected at TechEd. Interviews are counted, not candidates, so a candidate seen twice by the same panel counts twice. The row covers one round when Round is part of Group By, and every round it touched otherwise.',
  },
  {
    name: 'PRMedian (benchmark)',
    expr: 'Median of the per-panelist Pass rates in the same round',
    note: 'One benchmark each for R1, R2 and TechEd, over the selected period. Panelists with fewer than 5 interviews in that round are left out, so a thin sample cannot pull it. It is computed from the raw rows, so neither Group By nor the search box changes it. A row spanning several rounds is measured against those rounds’ medians, weighted by its interviews in each.',
  },
  {
    name: 'Deviation from PRMedian',
    expr: 'Pass rate − PRMedian (percentage points)',
    note: 'Worked out per round, then averaged across the row weighted by interviews. Rounds with no PRMedian are skipped. A large negative value means the panel rejects far more than its peers; a large positive one means it passes far more.',
  },
  {
    name: 'Hit ratio',
    expr: 'Selected ÷ (Selected + Rejected) × 100',
    note: 'Of the candidates this row passed, the share who were finally selected. Only candidates with a final outcome count; pending ones are left out unless "Include pending in Hit Ratio" is on, which adds them to the denominator.',
  },
  {
    name: 'Downstream reject rate',
    expr: 'Rejected ÷ (Selected + Rejected) × 100',
    note: 'The other side of Hit ratio, over the same denominator: of the candidates this row passed, the share later rejected. With pending included it counts them as losses too.',
  },
  {
    name: 'Panel Score',
    expr: '0.40 × Hit ratio + 0.25 × Calibration + 0.25 × Downstream + 0.10 × Sample',
    note: 'A 0–100 summary of the four numbers above, rounded to a whole point. Calibration = max(0, 100 − |Deviation| ÷ PRMedian × 100). Downstream = min(100, Cleared next round ÷ Passes × 100). Sample = min(100, Interviews ÷ 10 × 100). The weights are a proposal and have not been checked against hiring outcomes, so read it alongside its four inputs rather than on its own.',
  },
  {
    name: 'Final outcome (per candidate)',
    expr: 'Joined → Selected · else TechEd decision is final · else R2/R1 pass → Pending · R2/R1 fail → Rejected',
    note: 'A TechEd decision is always final, even with no R2 data. Passing R2 alone is not a final select: the candidate is Pending until TechEd decides. The R2 fallback that would make an R2 result final is off by default.',
  },
];

const PANEL_VARIABLES: VariableRow[] = [
  { name: 'Interviews', desc: 'Interviews behind this row' },
  { name: 'Passes', desc: 'Of those, the ones marked Select (HIRE / MUST_HIRE / Selected)' },
  { name: 'Rejects', desc: 'Interviews − Passes: every interview marked Reject or Knowledge Gap' },
  { name: 'ClearedR2', desc: 'Of Passes, how many went on to clear R2 *' },
  { name: 'ClearedTechEd', desc: 'Of Passes, how many went on to clear TechEd *' },
  { name: 'Selected', desc: 'Of the candidates this row passed, the ones finally selected' },
  { name: 'Rejected', desc: 'Of the candidates this row passed, the ones finally rejected' },
  { name: 'Pending', desc: 'Of the candidates this row passed, the ones with no final outcome yet' },
  { name: 'PassRate', desc: 'Pass rate, as a number (e.g. 62.5)' },
  { name: 'PRMedian', desc: 'The PRMedian this row is measured against, as a number *' },
  { name: 'Deviation', desc: 'Pass rate − PRMedian, in percentage points *' },
  { name: 'HitRatio', desc: 'Hit ratio, as a number *' },
  { name: 'DownstreamRejectRate', desc: 'Downstream reject rate, as a number *' },
];

const PANEL_HINT =
  '* Not every row has this — e.g. ClearedR2/ClearedTechEd only apply when Round is part of the current Group By, and the rates are blank when nothing has a final outcome yet. A custom ratio referencing one shows "—" for rows where it is unavailable, rather than treating it as zero.';

/**
 * Recruiter Stats formulas, read back off domain/RecruiterStatsAggregator and
 * service/RecruiterStatsService on 16 Dec 2026 (Interviews per hire on 22 Dec 2026). Note the
 * different unit: a recruiter row counts candidates, where a panel row counts interviews.
 */
const RECRUITER_FORMULAS: FormulaCard[] = [
  {
    name: 'Who a candidate belongs to',
    expr: 'The "Scheduled By" on the candidate’s earliest R1',
    note: 'Worked out over every loaded row, not just the selected period, so a candidate keeps the same recruiter in later periods. A blank falls through to the next R1, then to the earliest R2, then to Unassigned. Names are matched ignoring case and spacing.',
  },
  {
    name: 'Candidates',
    expr: 'Distinct candidates credited to this recruiter with an interview in the period',
    note: 'Counted once each, however many rounds they sat. This is the denominator behind most of the row.',
  },
  {
    name: 'Interviews',
    expr: 'R1 + R2 + TechEd interviews of those candidates in the period',
    note: 'Counted per interview, so one candidate can contribute several. Hover the cell for the split by round.',
  },
  {
    name: 'R1 / R2 / TechEd clear rate',
    expr: 'Candidates who passed the round ÷ candidates with a result in that round × 100',
    note: 'Per candidate, not per interview: a candidate with any fail in a round counts as a fail for it. Candidates who never reached the round are left out of both sides, so each rate is "of those who got this far".',
  },
  {
    name: 'Conversion rate',
    expr: 'Selected ÷ (Selected + Rejected) × 100',
    note: 'The share of this recruiter’s resolved candidates who were finally selected. Pending candidates join the denominator when "Include pending in Conversion Rate" is on. The outcome rule is the same one panel stats use, so the two tabs reconcile.',
  },
  {
    name: 'Interviews per hire',
    expr: 'Interviews ÷ Selected',
    note: 'The panel interviews this recruiter’s candidates took in the period for each candidate finally selected. Every interview counts, including those of candidates who were rejected or are still pending, because that is the panel time the pipeline used. A plain number, not a percentage, and the Include pending checkbox does not change it. Blank when nobody was selected. Pending candidates still to finish raise it in a short period, so compare recruiters over the same period. The KPI card’s overall figure is total interviews ÷ total selected.',
  },
  {
    name: 'Top drop-off',
    expr: 'The round where most of this recruiter’s rejected candidates failed',
    note: 'Each rejected candidate is attributed to the round whose fail decided it, in the resolver’s own order: TechEd when it exists, then R2, then R1. A tie goes to the earlier round, and it is blank when nobody was rejected.',
  },
  {
    name: 'Final status groups',
    expr: 'Joined · Dropped after select · Document mismatch · Rejected · In progress',
    note: 'Every TechEd "Final Status" wording funnels into these five by keyword. They are shown in the row expansion, and the whole line is dropped when the loaded data carries no Final Status at all, so an absent column never reads as a zero.',
  },
  {
    name: 'Recruiter mismatch',
    expr: 'Interviews in the period scheduled by someone other than the candidate’s recruiter',
    note: 'Common and not an error: R1 and R2 are often scheduled by different people. It is a data note in the expansion rather than a grid column for that reason.',
  },
];

const RECRUITER_VARIABLES: VariableRow[] = [
  { name: 'Candidates', desc: 'Candidates credited to this recruiter in the period' },
  { name: 'Interviews', desc: 'All their interviews in the period' },
  { name: 'R1Interviews', desc: 'Of those, the R1 interviews (likewise R2Interviews, TechEdInterviews)' },
  { name: 'R1Candidates', desc: 'Candidates with an R1 result (likewise R2Candidates, TechEdCandidates)' },
  { name: 'R1Cleared', desc: 'Of those, how many passed R1 (likewise R2Cleared, TechEdSelected)' },
  { name: 'R1ClearRate', desc: 'R1 clear rate as a number (likewise R2ClearRate, TechEdClearRate) *' },
  { name: 'Selected', desc: 'Candidates finally selected' },
  { name: 'Rejected', desc: 'Candidates finally rejected' },
  { name: 'Pending', desc: 'Candidates with no final outcome yet' },
  { name: 'ConversionRate', desc: 'Conversion rate as a number *' },
  { name: 'InterviewsPerHire', desc: 'Interviews ÷ Selected, as a number (e.g. 8.4) *' },
  { name: 'Joined', desc: 'Final Status group counts: also DroppedAfterSelect, DocumentMismatch, StatusRejected, InProgress †' },
  { name: 'RejectedAtR1', desc: 'Rejected candidates whose deciding fail was R1 (likewise RejectedAtR2, RejectedAtTechEd)' },
  { name: 'Mismatches', desc: 'Interviews scheduled by someone other than this candidate’s recruiter' },
];

const RECRUITER_HINT =
  '* A rate is blank when its denominator is zero — nobody reached that round, nothing has resolved yet, or (for InterviewsPerHire) nobody was selected. A custom ratio referencing one shows "—" for those rows rather than treating it as zero. † The five Final Status counts are all zero when the loaded data has no Final Status column at all, so check the row expansion before reading a zero as "nobody joined".';

export function RatioGuideModal({
  isOpen,
  onClose,
  scope = 'panel',
  customColumns,
  onAddCustomColumn,
  onRemoveCustomColumn,
}: RatioGuideModalProps) {
  const [name, setName] = useState('');
  const [formula, setFormula] = useState('');
  const [decimals, setDecimals] = useState(1);
  const [suffix, setSuffix] = useState('%');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isRecruiter = scope === 'recruiter';
  const formulas = isRecruiter ? RECRUITER_FORMULAS : PANEL_FORMULAS;
  const variables = isRecruiter ? RECRUITER_VARIABLES : PANEL_VARIABLES;
  const hint = isRecruiter ? RECRUITER_HINT : PANEL_HINT;
  const title = isRecruiter ? 'Recruiter formulas & custom ratios' : 'Panel formulas & custom ratios';
  const placeholder = isRecruiter ? 'e.g. (Selected / Candidates) * 100' : 'e.g. (Selected / Interviews) * 100';

  const handleAdd = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Give the column a name.');
      return;
    }
    const validationError = validateFormula(formula, scope);
    if (validationError) {
      setError(validationError);
      return;
    }
    onAddCustomColumn?.({
      name: trimmedName,
      formula: formula.trim(),
      decimals: Math.max(0, Math.min(4, decimals || 0)),
      suffix,
    });
    setName('');
    setFormula('');
    setError(null);
  };

  return (
    <div className={styles.overlay} onClick={onClose} role="dialog" aria-modal="true">
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <svg
              className={styles.icon}
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8v.01" />
            </svg>
            <h2 className={styles.title}>{title}</h2>
          </div>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close ratio guide modal">
            ✕
          </button>
        </div>

        {/* Modal Scroll Body */}
        <div className={styles.modalBody}>
          {/* Section 1: Built-in Ratios */}
          <div>
            <h3 className={styles.sectionTitle}>{isRecruiter ? 'How each recruiter number is worked out' : 'Built-in ratios'}</h3>
            <div className={styles.formulasGrid}>
              {formulas.map((f) => (
                <div className={styles.formulaCard} key={f.name}>
                  <span className={styles.formulaName}>{f.name}</span>
                  <code className={styles.formulaExpr}>{f.expr}</code>
                  <p className={styles.formulaNote}>{f.note}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Available Variables */}
          <div>
            <h3 className={styles.sectionTitle}>Available variables</h3>
            <table className={styles.varTable}>
              <tbody>
                {variables.map((v) => (
                  <tr key={v.name}>
                    <td>
                      <code className={styles.varCode}>{v.name}</code>
                    </td>
                    <td className={styles.varDesc}>{v.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={styles.hintText}>{hint}</p>
          </div>

          {/* Section 3: Custom ratio builder — only when wired to a table (Dashboard) */}
          {onAddCustomColumn && (
            <div>
              <h3 className={styles.sectionTitle}>Add a custom ratio column</h3>
              <div className={styles.builderForm}>
                <label className={styles.builderLabel}>
                  Column name
                  <input
                    type="text"
                    className={styles.builderInput}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Efficiency score"
                  />
                </label>
                <label className={styles.builderLabel}>
                  Formula
                  <input
                    type="text"
                    className={`${styles.builderInput} ${styles.builderFormulaInput}`}
                    value={formula}
                    onChange={(e) => setFormula(e.target.value)}
                    placeholder={placeholder}
                  />
                </label>
                <div className={styles.builderRow}>
                  <label className={styles.builderLabel}>
                    Decimals
                    <input
                      type="number"
                      min={0}
                      max={4}
                      className={styles.builderInput}
                      value={decimals}
                      onChange={(e) => setDecimals(parseInt(e.target.value, 10) || 0)}
                    />
                  </label>
                  <label className={styles.builderLabel}>
                    Suffix
                    <input
                      type="text"
                      className={styles.builderInput}
                      value={suffix}
                      onChange={(e) => setSuffix(e.target.value)}
                      placeholder="%"
                    />
                  </label>
                </div>
                <button className={styles.builderAddBtn} onClick={handleAdd}>
                  Add column
                </button>
                {error && <p className={styles.formulaError}>{error}</p>}
              </div>

              {customColumns && customColumns.length > 0 && (
                <div className={styles.customColumnsList}>
                  {customColumns.map((col) => (
                    <div key={col.id} className={styles.customColChip}>
                      <div>
                        <div className={styles.customColName}>{col.name}</div>
                        <code className={styles.customColFormula}>{col.formula}</code>
                      </div>
                      <button
                        className={styles.customColRemoveBtn}
                        onClick={() => onRemoveCustomColumn?.(col.id)}
                        aria-label={`Remove ${col.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
