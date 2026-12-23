/**
 * Custom column builder for the Panel Stats and Recruiter Stats tables (see the component doc below).
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  SAMPLE_VARS_BY_SCOPE,
  evaluateFormula,
  validateFormula,
  type CustomRatioColumn,
  type CustomRatioScope,
} from '../../../utils/customRatio';
import { CloseIcon, PlusIcon, useEscapeToClose, variablesForScope } from './RatioGuideModal';
import styles from './RatioGuideModal.module.css';

interface CustomColumnModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Which table the columns are added to. Each tab keeps its own list and its own variables. */
  scope: CustomRatioScope;
  customColumns: CustomRatioColumn[];
  onAddCustomColumn: (column: Omit<CustomRatioColumn, 'id'>) => void;
  onRemoveCustomColumn: (id: number) => void;
  /** Hands over to the read-only Ratio Guide, for the full definition behind each variable. */
  onOpenRatioGuide: () => void;
}

/**
 * Builds the user-defined ratio columns for the Panel Stats or Recruiter Stats table. Split out of
 * the Ratio Guide so the guide stays a read-only reference and this stays a short form: name,
 * formula (with one-click variable chips), format, and a live preview on sample values.
 */
export function CustomColumnModal({
  isOpen,
  onClose,
  scope,
  customColumns,
  onAddCustomColumn,
  onRemoveCustomColumn,
  onOpenRatioGuide,
}: CustomColumnModalProps) {
  const [name, setName] = useState('');
  const [formula, setFormula] = useState('');
  const [decimals, setDecimals] = useState(1);
  const [suffix, setSuffix] = useState('%');
  const [error, setError] = useState<string | null>(null);
  const formulaRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEscapeToClose(isOpen, onClose);

  // A fresh form each time it opens, with the cursor in the first field.
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    nameRef.current?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  const isRecruiter = scope === 'recruiter';
  const tableName = isRecruiter ? 'Recruiter Stats' : 'Panel Stats';
  const placeholder = isRecruiter ? 'e.g. (Selected / Candidates) * 100' : 'e.g. (Selected / Interviews) * 100';
  const variables = variablesForScope(scope);

  const trimmedFormula = formula.trim();
  const previewValue = trimmedFormula ? evaluateFormula(trimmedFormula, SAMPLE_VARS_BY_SCOPE[scope]) : null;
  const safeDecimals = Math.max(0, Math.min(4, decimals || 0));

  const insertVariable = (variable: string) => {
    const input = formulaRef.current;
    const start = input?.selectionStart ?? formula.length;
    const end = input?.selectionEnd ?? formula.length;
    const next = formula.slice(0, start) + variable + formula.slice(end);
    setFormula(next);
    setError(null);
    requestAnimationFrame(() => {
      input?.focus();
      const caret = start + variable.length;
      input?.setSelectionRange(caret, caret);
    });
  };

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Give the column a name.');
      nameRef.current?.focus();
      return;
    }
    const validationError = validateFormula(formula, scope);
    if (validationError) {
      setError(validationError);
      formulaRef.current?.focus();
      return;
    }
    onAddCustomColumn({ name: trimmedName, formula: trimmedFormula, decimals: safeDecimals, suffix });
    setName('');
    setFormula('');
    setError(null);
    nameRef.current?.focus();
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modalCard}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-column-title"
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <svg className={styles.icon} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16M15 4v16" />
            </svg>
            <div>
              <h2 className={styles.title} id="custom-column-title">Custom columns</h2>
              <p className={styles.subtitle}>Added to the {tableName} table for this session only</p>
            </div>
          </div>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close custom columns">
            <CloseIcon />
          </button>
        </div>

        <div className={styles.modalBody}>
          {customColumns.length > 0 && (
            <section>
              <h3 className={styles.sectionTitle}>In the table now ({customColumns.length})</h3>
              <div className={styles.customColumnsList}>
                {customColumns.map((col) => (
                  <div key={col.id} className={styles.customColChip}>
                    <div className={styles.customColText}>
                      <div className={styles.customColName}>{col.name}</div>
                      <code className={styles.customColFormula}>{col.formula}</code>
                    </div>
                    <button
                      type="button"
                      className={styles.customColRemoveBtn}
                      onClick={() => onRemoveCustomColumn(col.id)}
                      aria-label={`Remove ${col.name}`}
                      title="Remove column"
                    >
                      <CloseIcon />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className={styles.sectionTitle}>New column</h3>
            <form className={styles.builderForm} onSubmit={handleAdd} noValidate>
              <label className={styles.builderLabel}>
                Column name
                <input
                  ref={nameRef}
                  type="text"
                  className={styles.builderInput}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. Selection rate"
                  maxLength={40}
                />
              </label>

              <label className={styles.builderLabel}>
                Formula
                <input
                  ref={formulaRef}
                  type="text"
                  className={`${styles.builderInput} ${styles.builderFormulaInput}`}
                  value={formula}
                  onChange={(e) => {
                    setFormula(e.target.value);
                    setError(null);
                  }}
                  placeholder={placeholder}
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby="custom-column-vars custom-column-preview"
                />
              </label>

              <div id="custom-column-vars">
                <span className={styles.chipsLabel}>Insert a variable</span>
                <div className={styles.varChips}>
                  {variables.map((v) => (
                    <button
                      type="button"
                      key={v.name}
                      className={styles.varChip}
                      onClick={() => insertVariable(v.name)}
                      title={v.desc}
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
              </div>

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
                    maxLength={6}
                  />
                </label>
              </div>

              <div className={styles.preview} id="custom-column-preview" aria-live="polite">
                <span className={styles.previewLabel}>Preview on sample values</span>
                <span className={styles.previewValue}>
                  {!trimmedFormula
                    ? '—'
                    : previewValue === null
                      ? 'Can’t evaluate yet'
                      : `${previewValue.toFixed(safeDecimals)}${suffix}`}
                </span>
              </div>

              {error && (
                <p className={styles.formulaError} role="alert">
                  {error}
                </p>
              )}

              <div className={styles.formActions}>
                <button type="button" className={styles.linkBtn} onClick={onOpenRatioGuide}>
                  What does each variable mean?
                </button>
                <button type="submit" className={styles.primaryBtn}>
                  <PlusIcon />
                  Add column
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
