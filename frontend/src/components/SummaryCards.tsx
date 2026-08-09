import type { AggregatedRowResponse } from "../api/types";

/**
 * Same "hit ratio leads" hierarchy established during the earlier
 * responsive/visual-hierarchy pass on the original tool: the headline
 * metric is bigger, in the primary accent, and first — not just one KPI
 * tile among equals.
 */
export function SummaryCards({ rows }: { rows: AggregatedRowResponse[] }) {
  const totalInterviews = rows.reduce((sum, r) => sum + r.interviews, 0);
  const totalPasses = rows.reduce((sum, r) => sum + r.passes, 0);
  const panelists = new Set(rows.map((r) => r.panelist).filter(Boolean)).size;

  let weightedHit = 0;
  let hitDenom = 0;
  for (const r of rows) {
    if (r.hitRatioPct !== null) {
      weightedHit += r.hitRatioPct * r.passes;
      hitDenom += r.passes;
    }
  }
  const avgHit = hitDenom ? Math.round((weightedHit / hitDenom) * 10) / 10 : null;
  const avgPassRate = totalInterviews ? Math.round((100 * totalPasses / totalInterviews) * 10) / 10 : 0;

  return (
    <div>
      <p className="eyebrow" style={{ marginTop: "1.5rem" }}>
        At a glance
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 12,
        }}
      >
        <StatCard label="Avg hit ratio" value={avgHit === null ? "—" : `${avgHit}%`} lead />
        <StatCard label="Avg pass rate" value={`${avgPassRate}%`} />
        <StatCard label="Interviews processed" value={totalInterviews.toLocaleString()} />
        <StatCard label="Panelists" value={panelists.toLocaleString()} />
      </div>
    </div>
  );
}

function StatCard({ label, value, lead }: { label: string; value: string; lead?: boolean }) {
  return (
    <div
      style={{
        background: lead ? "var(--accent-soft)" : "var(--surface)",
        border: "1px solid var(--border)",
        borderTop: `2px solid ${lead ? "var(--accent)" : "var(--brand-orange-text)"}`,
        borderRadius: "var(--radius)",
        padding: "1rem 1.1rem",
      }}
    >
      <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 6px" }}>{label}</p>
      <p
        style={{
          fontSize: lead ? 30 : 24,
          fontWeight: 600,
          margin: 0,
          color: lead ? "var(--accent)" : "var(--ink)",
        }}
      >
        {value}
      </p>
    </div>
  );
}
