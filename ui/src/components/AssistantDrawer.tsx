// "Your assistant" (#88, mockup v3): a drawer with a briefing built from the situation report by a
// fixed template, with no model. The conversation is the chat panel (ChatDock).
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Sitrep } from "../lib/api.ts";
import { clock, percent } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { toAsks } from "../lib/needs.ts";
import { listOf } from "../lib/plural.ts";
import { summarize } from "../lib/report.ts";
import type { Kind, Row } from "../lib/rows.ts";
import { Badge } from "./CommandMap.tsx";
import { Mark } from "./Mark.tsx";

interface Props { s: Sitrep; rows: Row[]; t: T; lang: Lang; onClose: () => void }

const names = (rows: Row[], kind: Kind, lang: Lang) => listOf(lang, rows.filter((r) => r.kind === kind).slice(0, 3).map((r) => r.name));

export function AssistantDrawer({ s, rows, t, lang, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [onClose]);
  const r = summarize(s);
  const asks = toAsks(s);
  const n = (k: Kind) => rows.filter((x) => x.kind === k && !(k === "working" && x.unknown === true)).length; // unknown is never working (P6-152)
  const lines: { kind: Kind; head: string; body: string }[] = [];
  if (asks.length > 0) lines.push({ kind: "needs", head: t("brief.needs", { n: asks.length }), body: listOf(lang, asks.slice(0, 3).map((a) => a.who)) });
  if (n("stuck") > 0) lines.push({ kind: "stuck", head: t("brief.stuck", { n: n("stuck") }), body: names(rows, "stuck", lang) });
  lines.push({ kind: "working", head: t("brief.working", { n: n("working") }), body: t("brief.since", { time: clock(s.from, lang), c: r.toolCalls, files: r.files, f: r.toolFailures }) });
  if (n("idle") > 0) lines.push({ kind: "idle", head: t("brief.idle", { n: n("idle") }), body: "" });
  const q = s.quota.recorded ? s.quota.fiveHourPct : undefined;
  return (
    <div className="fixed inset-0 z-40" role="presentation">
      <button type="button" className="absolute inset-0 bg-sunken/60" aria-label={t("brief.close")} tabIndex={-1} onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-labelledby="brief-title"
        className="drawer absolute inset-y-3 end-3 flex w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-y-auto rounded-xl border border-hairline bg-overlay shadow-2xl">
        <header className="flex items-start gap-3 border-b border-hairline p-4">
          <Mark size={28} />
          <div className="min-w-0 flex-1">
            <h2 id="brief-title" className="text-lg font-semibold">{t("brief.title")}</h2>
            <p className="text-sm text-stone">{t("brief.lead")}</p>
          </div>
          <button ref={close} type="button" onClick={onClose} aria-label={t("brief.close")} className="grid size-8 place-items-center rounded-md text-stone hover:text-ink"><X size={16} aria-hidden /></button>
        </header>
        <div className="flex flex-col gap-4 p-4 text-sm">
          <p className="text-base font-semibold">{t("brief.at", { time: clock(s.to, lang) })}</p>
          {asks.length === 0 && n("stuck") === 0 && <p>{t("brief.calm")}</p>}
          <ul className="flex flex-col gap-3">
            {lines.map((l) => (
              <li key={l.kind} className="flex gap-2.5">
                <svg viewBox="-7 -7 14 14" width="12" height="12" className="mt-1 shrink-0" aria-hidden><Badge kind={l.kind} /></svg>
                <p><span className="font-semibold">{l.head}</span>{l.body && <> <bdi>{l.body}</bdi></>}</p>
              </li>
            ))}
          </ul>
          {q !== undefined && <p className="text-stone">{t("brief.quota", { pct: percent(q, lang) })}</p>}
          <p className="border-t border-hairline pt-3 text-xs text-stone">{t("brief.foot")}</p>
        </div>
      </aside>
    </div>
  );
}
