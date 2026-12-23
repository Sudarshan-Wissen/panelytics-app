/**
 * Entry point: mounts <App /> into #root and loads the global styles (index.css, which pulls in the design tokens).
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
