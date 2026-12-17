import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { isNeedsTap } from "./lib/push.ts";
import "./fonts.css";
import "./styles.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);

// The shell-only service worker (P6-006): only in a secure context, and never in the dev server.
if (!import.meta.env.DEV && window.isSecureContext && "serviceWorker" in navigator) {
  // silent: the shell-only service worker is an extra; the page works without it
  void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  // A tap on its notification brings this page to the front, at Needs you.
  navigator.serviceWorker.addEventListener("message", (e) => { if (isNeedsTap(e.data)) location.hash = "needs"; });
}
