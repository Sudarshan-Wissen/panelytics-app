import type { CSSProperties } from "react";
import type { AggregatedRowResponse } from "../api/types";

function signal(row: AggregatedRowResponse): { label: string; cls: string } {
  if (row.passes < 5) return { label: "Low sample", cls: "signal-neutral" };
  if (row.hitRatioPct === null) return { label: "Pending", cls: "signal-neutral" };
  if (row.hitRatioPct >= 50) return { label: "Strong", cls: "signal-good" };
  if (row.hitRatioPct >= 30) return { label: "Watch", cls: "signal-watch" };
  return { label: "Miscalibrated", cls: "signal-poor" };
}

const SIGNAL_STYLES: Record<string, { bg: string; fg: string }> = {
  "signal-good": { bg: "var(--good-bg)", fg: "var(--good)" },
  "signal-watch": { bg: "var(--watch-bg)", fg: "var(--watch)" },
  "signal-poor": { bg: "var(--poor-bg)", fg: "var(--poor)" },
  "signal-neutral": { bg: "var(--neutral-bg)", fg: "var(--neutral)" },
};

/**
 * Same signal thresholds as the original tool's getSignal() — under 5
 * passes is "Low sample" regardless of ratio, 50%+ is "Strong", 30-49% is
 * "Watch", under 30% is "Miscalibrated". A null hit ratio (all-Pending
 * group) reads as "Pending" here rather than a blank cell.
 */
export function ResultsTable({ rows }: { rows: AggregatedRowResponse[] }) {
  const columns = [
    { key: "panelist", label: "Panelist" },
    { key: "skill", label: "Skill" },
    { key: "round", label: "Round" },
    { key: "director", label: "Director" },
  ].filter((c) => rows.some((r) => (r as unknown as Record<string, unknown>)[c.key] !== null));

  return (
    <div
      style={{
        marginTop: "1.25rem",
        overflowX: "auto",
        border: "3px solid var(--accent)",
        borderRadius: "var(--radius)",
        background: "var(--surface)",
      }}
    >
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={thStyle}>
                {c.label}
              </th>
            ))}
            <th style={{ ...thStyle, textAlign: "right" }}>Interviews</th>
            <th style={{ ...thStyle, textAlign: "right" }}>Passes</th>
            <th style={{ ...thStyle, textAlign: "right" }}>Hit ratio</th>
            <th style={{ ...thStyle, textAlign: "right" }}>Pending</th>
            <th style={thStyle}>Signal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const sig = signal(row);
            const sigStyle = SIGNAL_STYLES[sig.cls];
            return (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.key} style={tdStyle}>
                    {(row as unknown as Record<string, unknown>)[c.key] as string}
                  </td>
                ))}
                <td style={{ ...tdStyle, textAlign: "right", fontFamily: "'Courier New', monospace" }}>
                  {row.interviews}
                </td>
                <td style={{ ...tdStyle, textAlign: "right", fontFamily: "'Courier New', monospace" }}>
                  {row.passes}
                </td>
                <td style={{ ...tdStyle, textAlign: "right", fontFamily: "'Courier New', monospace" }}>
                  {row.hitRatioPct === null ? "…" : `${row.hitRatioPct}%`}
                </td>
                <td style={{ ...tdStyle, textAlign: "right", fontFamily: "'Courier New', monospace" }}>
                  {row.pendingCount}
                </td>
                <td style={tdStyle}>
                  <span
                    style={{
                      display: "inline-block",
                      padding: "3px 10px",
                      borderRadius: "var(--radius-full)",
                      fontSize: 11,
                      fontWeight: 600,
                      background: sigStyle.bg,
                      color: sigStyle.fg,
                    }}
                  >
                    {sig.label}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const thStyle: CSSProperties = {
  textAlign: "left",
  padding: "11px 12px",
  fontWeight: 500,
  color: "var(--muted)",
  borderBottom: "1px solid var(--border)",
};

const tdStyle: CSSProperties = {
  padding: "10px 12px",
  borderBottom: "1px solid var(--border)",
};
