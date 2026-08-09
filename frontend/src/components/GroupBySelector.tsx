import type { GroupDimension } from "../api/types";

const OPTIONS: { value: GroupDimension; label: string }[] = [
  { value: "PANELIST", label: "Panelist" },
  { value: "SKILL", label: "Skill" },
  { value: "ROUND", label: "Round" },
  { value: "DIRECTOR", label: "Director" },
];

/**
 * The Group By Director / Group By Skill ask, generalized: any combination
 * of dimensions the backend's StatsAggregator supports, not just two fixed
 * presets — Panelist+Skill+Round (the original funnel table) is just the
 * default selection here, not special-cased.
 */
export function GroupBySelector({
  value,
  onChange,
}: {
  value: GroupDimension[];
  onChange: (next: GroupDimension[]) => void;
}) {
  function toggle(dim: GroupDimension) {
    if (value.includes(dim)) {
      if (value.length === 1) return; // must group by at least one dimension
      onChange(value.filter((d) => d !== dim));
    } else {
      onChange([...value, dim]);
    }
  }

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <span style={{ fontSize: 12, color: "var(--muted)" }}>Group by</span>
      {OPTIONS.map((opt) => {
        const active = value.includes(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => toggle(opt.value)}
            style={{
              fontSize: 12.5,
              fontWeight: 500,
              padding: "6px 12px",
              borderRadius: "var(--radius-full)",
              border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
              background: active ? "var(--accent)" : "var(--surface)",
              color: active ? "#fff" : "var(--ink)",
              cursor: "pointer",
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
