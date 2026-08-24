import styles from './RatioGuideModal.module.css';

interface RatioGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RatioGuideModal({ isOpen, onClose }: RatioGuideModalProps) {
  if (!isOpen) return null;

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
                  <td><code className={styles.varCode}>DownstreamRejected</code></td>
                  <td className={styles.varDesc}>Of Passes, how many were rejected later *</td>
                </tr>
                <tr>
                  <td><code className={styles.varCode}>Selected</code></td>
                  <td className={styles.varDesc}>Of Passes, how many were ultimately selected *</td>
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
              </tbody>
            </table>
            <p className={styles.hintText}>* Only available once the full dataset has finished parsing.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
