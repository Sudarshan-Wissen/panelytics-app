export function DemoBanner({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div
      style={{
        background: "var(--watch-bg)",
        color: "var(--watch)",
        padding: "0.6rem 1rem",
        borderRadius: "var(--radius)",
        fontSize: 13,
        marginBottom: "1rem",
      }}
    >
      Showing demo data — the Java backend at <code>localhost:8080</code> isn't reachable, so this is
      fixture data rather than a live upload. Run <code>mvn spring-boot:run</code> in{" "}
      <code>panelytics-backend/</code> to see real numbers.
    </div>
  );
}
