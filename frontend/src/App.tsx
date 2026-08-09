import { useEffect, useState } from "react";
import "./App.css";
import { fetchPending, fetchStats } from "./api/client";
import type { AggregatedRowResponse, GroupDimension, PendingCandidateResponse } from "./api/types";
import { DemoBanner } from "./components/DemoBanner";
import { GroupBySelector } from "./components/GroupBySelector";
import { PendingPanel } from "./components/PendingPanel";
import { PeriodSelector, type Period } from "./components/PeriodSelector";
import { ResultsTable } from "./components/ResultsTable";
import { SummaryCards } from "./components/SummaryCards";

type Tab = "dashboard" | "pending" | "directors";

function App() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [groupBy, setGroupBy] = useState<GroupDimension[]>(["PANELIST", "SKILL", "ROUND"]);
  const [period, setPeriod] = useState<Period>("ALL");
  const [includePending, setIncludePending] = useState(false);

  const [stats, setStats] = useState<AggregatedRowResponse[]>([]);
  const [pending, setPending] = useState<PendingCandidateResponse[]>([]);
  const [isFixtureData, setIsFixtureData] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchStats({ groupBy, period: period === "ALL" ? undefined : period, includePending }),
      fetchPending(),
    ]).then(([statsResult, pendingResult]) => {
      setStats(statsResult.data);
      setPending(pendingResult.data);
      setIsFixtureData(statsResult.isFixture || pendingResult.isFixture);
      setLoading(false);
    });
  }, [groupBy, period, includePending]);

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "2rem 1.5rem 4rem" }}>
      <div style={{ height: 6, background: "var(--accent)", margin: "-2rem -1.5rem 2rem" }} />

      <header>
        <p className="eyebrow" style={eyebrowStyle}>
          Interview panel analytics
        </p>
        <h1 style={h1Style}>PANELYTICS</h1>
        <p style={{ color: "var(--muted)", fontSize: 16, marginTop: "0.5rem" }}>
          Java + React build of the production plan — Group By Director/Skill, YTD/QTD/YTY, and Pending
          interviews, backed by the same domain rules as the original tool.
        </p>
      </header>

      <nav style={{ display: "flex", gap: 8, marginTop: "1.5rem", borderBottom: "2px solid var(--accent)" }}>
        {(["dashboard", "pending", "directors"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: "10px 16px",
              border: "none",
              background: "none",
              borderBottom: tab === t ? "3px solid var(--accent)" : "3px solid transparent",
              fontWeight: tab === t ? 700 : 500,
              color: tab === t ? "var(--ink)" : "var(--muted)",
              cursor: "pointer",
              fontSize: 13,
              textTransform: "capitalize",
            }}
          >
            {t === "pending" ? `Pending (${pending.length})` : t}
          </button>
        ))}
      </nav>

      <DemoBanner visible={isFixtureData} />

      {tab === "dashboard" && (
        <>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", marginTop: "1.5rem" }}>
            <GroupBySelector value={groupBy} onChange={setGroupBy} />
            <PeriodSelector value={period} onChange={setPeriod} />
          </div>
          {loading ? (
            <p style={{ color: "var(--muted)", marginTop: "2rem" }}>Loading…</p>
          ) : (
            <>
              <SummaryCards rows={stats} />
              <ResultsTable rows={stats} />
            </>
          )}
        </>
      )}

      {tab === "pending" && (
        <PendingPanel candidates={pending} includeInCalculation={includePending} onToggle={setIncludePending} />
      )}

      {tab === "directors" && <DirectorsAdminStub />}

      <footer style={{ marginTop: "3rem", paddingTop: "1.5rem", borderTop: "2px solid var(--accent)", textAlign: "center" }}>
        <p style={{ fontSize: 12, color: "var(--muted)" }}>
          Panelytics · Java/Spring Boot + React build ·{" "}
          <span style={{ color: "var(--brand-orange-text)" }}>built by Sudarshan Garg</span>
        </p>
      </footer>
    </div>
  );
}

function DirectorsAdminStub() {
  return (
    <div style={{ marginTop: "1.5rem", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1.5rem" }}>
      <p style={{ fontWeight: 700, fontSize: 14, margin: "0 0 10px" }}>Panel → Director mapping</p>
      <p style={{ fontSize: 13, color: "var(--muted)" }}>
        Wired to <code>GET/POST /api/directors/mapping</code> on the backend. Until that endpoint is live in
        this preview, this tab is a placeholder — see <code>DirectorController.java</code> for the
        implementation and <code>panelytics_production_architecture_plan.md</code> §0 for why this starts as
        an admin-managed table rather than a live Zoho feed.
      </p>
    </div>
  );
}

const eyebrowStyle = {
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: "0.04em",
  textTransform: "uppercase" as const,
  color: "var(--brand-orange-text)",
  margin: "0 0 6px",
};

const h1Style = {
  fontSize: 32,
  fontWeight: 800,
  textTransform: "uppercase" as const,
  letterSpacing: "0.03em",
  margin: "0 0 6px",
};

export default App;
