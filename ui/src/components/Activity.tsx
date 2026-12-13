// The Activity panel (#88, mockup v3): the newest events from GET /api/activity, read again each time
// the live picture changes. Read only; the server sends allow-listed fields only.
import { Activity as Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { parseActivity, toLines } from "../lib/activity.ts";
import type { ActivityItem } from "../lib/activity.ts";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";

export function Activity({ version, t, lang, max = 8 }: { version: string; t: T; lang: Lang; max?: number }) {
  const [items, setItems] = useState<ActivityItem[] | "error">();
  useEffect(() => {
    let alive = true;
    fetch("/api/activity", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v: unknown) => alive && setItems(parseActivity(v) ?? "error"), () => alive && setItems("error"));
    return () => { alive = false; };
  }, [version]);
  const lines = Array.isArray(items) ? toLines(items).slice(0, max) : [];
  return (
    <section aria-labelledby="act-title" className="rounded-xl border border-hairline bg-raised">
      <header className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <h2 id="act-title" className="flex items-center gap-2 font-semibold"><Icon size={16} strokeWidth={1.75} aria-hidden />{t("act.title")}</h2>
        <p className="text-xs text-stone">{t("act.note")}</p>
      </header>
      {items === "error" && <p className="p-4 text-sm text-stone">{t("act.error")}</p>}
      {Array.isArray(items) && lines.length === 0 && <p className="p-4 text-sm text-stone">{t("act.none")}</p>}
      {lines.length > 0 && (
        <ol className="flex flex-col gap-2.5 p-4 text-sm">
          {lines.map((l) => (
            <li key={l.key} className="flex gap-3">
              <time dateTime={l.ts} className="shrink-0 font-mono text-xs leading-5 text-stone">{clock(l.ts, lang)}</time>
              <p className="min-w-0"><bdi className={`font-semibold ${l.hot ? "text-torii" : ""}`}>{l.who}</bdi> <bdi className="break-words">{t(l.word, l.vars)}</bdi></p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
