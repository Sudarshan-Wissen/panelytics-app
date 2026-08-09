export type Period = "ALL" | "YTD" | "QTD" | "YTY";

const OPTIONS: { value: Period; label: string }[] = [
  { value: "ALL", label: "All time" },
  { value: "YTD", label: "YTD" },
  { value: "QTD", label: "QTD" },
  { value: "YTY", label: "YTY" },
];

export function PeriodSelector({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="control">
      <label htmlFor="periodSelect" style={{ fontSize: 12, color: "var(--muted)" }}>
        Period
      </label>
      <select
        id="periodSelect"
        value={value}
        onChange={(e) => onChange(e.target.value as Period)}
        style={{
          fontFamily: "inherit",
          fontSize: 13,
          padding: "9px 10px",
          minHeight: 40,
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-sm)",
          background: "var(--surface)",
          color: "var(--ink)",
        }}
      >
        {OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
