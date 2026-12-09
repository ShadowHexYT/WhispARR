import { createRoot } from "react-dom/client";
import App from "./App";
import { loadBoot } from "./lib/api";
import "./styles/app.css";

// Block the browser context menu and reload keys so it feels like an app, not a page.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement;
  if (!t.closest("input, textarea, .selectable")) e.preventDefault();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r")) e.preventDefault();
});

loadBoot().then(() => {
  createRoot(document.getElementById("root")!).render(<App />);
});
