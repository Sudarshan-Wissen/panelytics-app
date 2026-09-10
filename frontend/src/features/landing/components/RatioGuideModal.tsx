import { useState } from 'react';
import { validateFormula, type CustomRatioColumn } from '../../../utils/customRatio';
import styles from './RatioGuideModal.module.css';

interface RatioGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * When provided, the modal also shows the "Add a custom ratio column"
   * builder, wired to the caller's table. Omit both to keep the modal a
   * read-only guide (its Home-page usage has no table to attach columns to).
   */
  customColumns?: CustomRatioColumn[];
  onAddCustomColumn?: (column: Omit<CustomRatioColumn, 'id'>) => void;
  onRemoveCustomColumn?: (id: number) => void;
}

export function RatioGuideModal({
  isOpen,
  onClose,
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

  const handleAdd = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Give the column a name.');
      return;
    }
    const validationError = validateFormula(formula);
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
            <h2 className={styles.title}>Formulas & Custom Ratio Guide</h2>
          </div>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close ratio guide modal">
            ✕
          </button>
        </div>

        {/* Modal Scroll Body */}
        <div className={styles.modalBody}>
          {/* Section 1: Built-in Ratios */}
          <div>
            <h3 className={styles.sectionTitle}>Built-in ratios</h3>
            <div className={styles.formulasGrid}>
              <div className={styles.formulaCard}>
                <span className={styles.formulaName}>Pass rate</span>
                <code className={styles.formulaExpr}>Passes ÷ Interviews × 100</code>
                <p className={styles.formulaNote}>
                  Of everyone this panelist interviewed in this round, the share they marked Select (HIRE or MUST_HIRE).
                </p>
              </div>

              <div className={styles.formulaCard}>
                <span className={styles.formulaName}>Downstream reject rate</span>
                <code className={styles.formulaExpr}>DownstreamRejected ÷ Passes × 100</code>
                <p className={styles.formulaNote}>
                  Of the candidates this panelist passed, the share who were later rejected in a subsequent round. Only computed once the full file has finished parsing, since it depends on rounds a candidate may not have reached yet.
                </p>
              </div>

              <div className={styles.formulaCard}>
                <span className={styles.formulaName}>Hit ratio</span>
                <code className={styles.formulaExpr}>Selected ÷ Passes × 100 (= 100 − Downstream reject rate)</code>
                <p className={styles.formulaNote}>
                  Of the candidates this panelist passed, the share who were ultimately selected: the core efficiency signal, tying a panelist's decision to a real hiring outcome.
                </p>
              </div>

              <div className={styles.formulaCard}>
                <span className={styles.formulaName}>Selection rate</span>
                <code className={styles.formulaExpr}>Passes ÷ Interviews × 100 (= Pass rate)</code>
                <p className={styles.formulaNote}>
                  Of everyone this row interviewed, the share this panelist marked Select at this round. Identical to
                  Pass rate by construction — both columns exist because custom formulas may reference either name.
                </p>
              </div>

              <div className={styles.formulaCard}>
                <span className={styles.formulaName}>SR Mean</span>
                <code className={styles.formulaExpr}>Σ Passes ÷ Σ Interviews × 100 (all rows in view)</code>
                <p className={styles.formulaNote}>
                  The Selection rate benchmark for the current Group By and Time Period, weighted across every
                  interview in view — an interview-weighted average, not a true median. A row's Selection rate should
                  sit close to this — a large gap either way is a calibration signal worth a closer look.
                </p>
              </div>

              <div className={styles.formulaCard}>
                <span className={styles.formulaName}>Final outcome (per candidate)</span>
                <code className={styles.formulaExpr}>
                  TechEd Select → Selected · else R2 Select (no TechEd data) → Selected · else Rejected
                </code>
                <p className={styles.formulaNote}>
                  Configurable in the "Final select criteria" settings panel.
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Available Variables */}
          <div>
            <h3 className={styles.sectionTitle}>Available variables</h3>
            <table className={styles.varTable}>
              <tbody>
                <tr>
                  <td><code className={styles.varCode}>Interviews</code></td>
                  <td className={styles.varDesc}>Total interviews by this panelist in this round</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>Passes</code></td>
                  <td className={styles.varDesc}>Count marked Select (HIRE / MUST_HIRE)</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>Fails</code></td>
                  <td className={styles.varDesc}>Count marked Reject (REJECT / KNOWLEDGE_GAP)</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>ClearedR2</code></td>
                  <td className={styles.varDesc}>Of Passes, how many cleared R2 *</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>ClearedTechEd</code></td>
                  <td className={styles.varDesc}>Of Passes, how many cleared TechEd *</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>Selected</code></td>
                  <td className={styles.varDesc}>Ultimately selected (final outcome)</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>Rejected</code></td>
                  <td className={styles.varDesc}>Ultimately rejected (final outcome)</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>Pending</code></td>
                  <td className={styles.varDesc}>No terminal outcome yet</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>PassRate</code></td>
                  <td className={styles.varDesc}>Pass rate, as a number (e.g. 62.5)</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>DownstreamRejectRate</code></td>
                  <td className={styles.varDesc}>Downstream reject rate, as a number *</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>HitRatio</code></td>
                  <td className={styles.varDesc}>Hit ratio, as a number *</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>SelectionRate</code></td>
                  <td className={styles.varDesc}>Selection rate, as a number *</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>SRMean</code></td>
                  <td className={styles.varDesc}>Selection rate benchmark across all rows in the current view (a weighted mean, not a median)</td>
                </tr>
              </tbody>
            </table>
            <p className={styles.hintText}>
              * Not every row has this — e.g. ClearedR2/ClearedTechEd only apply when Round is part of the current
              Group By. A custom ratio referencing one shows "—" for rows where it's unavailable, rather than
              treating it as zero.
            </p>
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
                    placeholder="e.g. (Selected / Interviews) * 100"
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
