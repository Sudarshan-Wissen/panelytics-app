import type { PendingCandidateResponse } from "../api/types";

/**
 * The Pending-interviews ask: "which all interviews are into pending
 * state and a checkbox to consider them in final calculation or not."
 * This list is always the full Pending set, regardless of the checkbox —
 * the checkbox only changes whether they count in the ratio math shown in
 * ResultsTable (wired via the `includePending` query param on
 * GET /api/stats). Default is unchecked, matching the plan's rationale:
 * don't build a confident-looking ratio on candidates who haven't
 * finished the pipeline yet.
 */
export function PendingPanel({
  candidates,
  includeInCalculation,
  onToggle,
}: {
  candidates: PendingCandidateResponse[];
  includeInCalculation: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div
      style={{
        marginTop: "1.5rem",
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        padding: "1.5rem",
      }}
    >
      <p style={{ fontWeight: 700, fontSize: 14, margin: "0 0 10px" }}>
        Pending interviews ({candidates.length})
      </p>
      <label
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 8,
          fontSize: 13,
          padding: "7px 0",
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={includeInCalculation}
          onChange={(e) => onToggle(e.target.checked)}
          style={{ marginTop: 3, width: 16, height: 16, cursor: "pointer" }}
        />
        <span>
          Include Pending candidates in Hit Ratio / Downstream Reject % calculations{" "}
          <em style={{ color: "var(--muted)", fontStyle: "normal" }}>
            (off by default — a Pending candidate hasn't been rejected, so counting them as a loss overstates it)
          </em>
        </span>
      </label>

      {candidates.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--muted)" }}>No candidates currently pending a final outcome.</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginTop: 10 }}>
          <thead>
            <tr>
              <th style={thStyle}>Candidate</th>
              <th style={thStyle}>Panelist</th>
              <th style={thStyle}>Skill</th>
              <th style={thStyle}>Status</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c) => (
              <tr key={c.candidate}>
                <td style={tdStyle}>{c.candidateName || c.candidate}</td>
                <td style={tdStyle}>{c.panelist || "—"}</td>
                <td style={tdStyle}>{c.skill || "—"}</td>
                <td style={tdStyle}>{c.basis}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const thStyle = {
  textAlign: "left" as const,
  padding: "6px 8px",
  color: "var(--muted)",
  fontWeight: 500,
  borderBottom: "1px solid var(--border)",
};

const tdStyle = {
  padding: "6px 8px",
  borderBottom: "1px solid var(--border)",
};
