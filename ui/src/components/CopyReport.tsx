// "Copy report": fetches the situation report as Markdown and puts it on the clipboard.
import { useRef, useState } from "react";
import type { T } from "../lib/i18n.ts";

export function CopyReport({ t }: { t: T }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  const flash = (s: "done" | "failed"): void => {
    setState(s);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2000);
  };
  const copy = (): void => {
    fetch("/api/report.md", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((md) => navigator.clipboard.writeText(md))
      .then(() => flash("done"), () => flash("failed"));
  };
  return (
    <button type="button" onClick={copy} aria-live="polite"
      className="rounded-md border border-strong px-3 py-1.5 text-sm transition-colors hover:border-ink active:scale-[0.97]">
      {t(state === "done" ? "report.copied" : state === "failed" ? "report.copyFailed" : "report.copy")}
    </button>
  );
}
