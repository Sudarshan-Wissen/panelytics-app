import { useState, useEffect } from "react";
import "./App.css";

function App() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [count, setCount] = useState(0);
  const [activeTab, setActiveTab] = useState<"features" | "demo">("features");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <div className="app-container fade-in">
      {/* Header Navigation */}
      <header className="app-header">
        <a href="#" className="brand-logo">
          <div className="brand-icon">R</div>
          <span>React App</span>
        </a>

        <div className="nav-controls">
          <span className="badge">v19.0 Fresh Build</span>
          <button
            className="btn btn-icon"
            onClick={toggleTheme}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-label="Toggle Theme"
          >
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-section">
        <span className="badge" style={{ animation: "pulseGlow 3s infinite" }}>
          🚀 Vite + React + TypeScript
        </span>
        <h1 className="hero-title">
          Build Exceptional <br />
          <span className="gradient-text">Web Applications</span>
        </h1>
        <p className="hero-subtitle">
          Welcome to your fresh, modular React application. Fully configured with modern CSS tokens,
          fluid animations, component structure, and responsive design systems.
        </p>
        <div className="hero-actions">
          <button
            className={`btn ${activeTab === "features" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setActiveTab("features")}
          >
            Explore Overview
          </button>
          <button
            className={`btn ${activeTab === "demo" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setActiveTab("demo")}
          >
            Interactive Demo
          </button>
        </div>
      </section>

      {/* Main Content Tabs */}
      {activeTab === "features" ? (
        <section className="features-section fade-in">
          <div className="section-header">
            <h2 className="section-title">Core Architecture</h2>
            <p className="section-desc">Clean state foundation ready for building your features</p>
          </div>

          <div className="grid-3">
            <div className="glass-card feature-card">
              <div className="feature-icon">⚡</div>
              <h3 className="feature-title">Lightning Fast Vite 8</h3>
              <p className="feature-desc">
                Instant HMR (Hot Module Replacement) with optimized bundle delivery and TypeScript support.
              </p>
            </div>

            <div className="glass-card feature-card">
              <div className="feature-icon">🎨</div>
              <h3 className="feature-title">Vanilla CSS Design System</h3>
              <p className="feature-desc">
                Clean custom properties, glassmorphism, responsive grid utilities, and dark/light theme switching.
              </p>
            </div>

            <div className="glass-card feature-card">
              <div className="feature-icon">🧩</div>
              <h3 className="feature-title">React 19 Engine</h3>
              <p className="feature-desc">
                Powered by the latest React features, concurrent rendering, and strict type checking.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <section className="features-section fade-in">
          <div className="section-header">
            <h2 className="section-title">State & Component Demo</h2>
            <p className="section-desc">Test reactive state updates and interactive controls</p>
          </div>

          <div className="glass-card demo-card" style={{ maxWidth: 600, margin: "0 auto", width: "100%" }}>
            <div className="counter-display">
              <button className="btn btn-secondary" onClick={() => setCount((c) => c - 1)}>
                -
              </button>
              <span className="counter-value gradient-text">{count}</span>
              <button className="btn btn-primary" onClick={() => setCount((c) => c + 1)}>
                +
              </button>
            </div>
            <div style={{ display: "flex", gap: "1rem", justifyContent: "center" }}>
              <button className="btn btn-secondary" onClick={() => setCount(0)}>
                Reset Counter
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Environment Status Card */}
      <section className="glass-card" style={{ display: "flex", justifyContent: "space-around", flexWrap: "wrap", gap: "1.5rem", textAlign: "center" }}>
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Framework</div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, marginTop: "0.25rem" }}>React 19</div>
        </div>
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Bundler</div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, marginTop: "0.25rem" }}>Vite 8</div>
        </div>
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Language</div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, marginTop: "0.25rem" }}>TypeScript 6</div>
        </div>
        <div>
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Theme Mode</div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, marginTop: "0.25rem", textTransform: "capitalize" }}>{theme} Mode</div>
        </div>
      </section>

      {/* Footer */}
      <footer className="app-footer">
        <p>Fresh React Application scaffolded and ready for development.</p>
      </footer>
    </div>
  );
}

export default App;
