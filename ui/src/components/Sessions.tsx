// The Sessions tab: every agent session of the last 24 hours, live ones first. Ended ones read "Done".
import { blockerText } from "../lib/server-text.ts";
import { useState } from "react";
import type { Sitrep, SitrepSession } from "../lib/api.ts";
import { count } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { pinFirst } from "../lib/pins.ts";
import type { Pins } from "../lib/pins.ts";
import { usePace } from "../hooks/usePace.ts";
import { SessionLocks } from "./SessionLocks.tsx";
import { SessionTools } from "./SessionTools.tsx";
import { Status } from "./Status.tsx";

const RANK = { needs: 0, stuck: 1, working: 2, idle: 3, done: 4 } as const;
const kindOf = (x: SitrepSession) => (x.ended ? "done" : x.ask ? "needs" : x.state);
export const th = "px-3 py-2 text-xs font-normal text-stone";
export const NUM = new Set<Key>(["col.prompts", "col.tools", "col.failed", "col.issues", "col.runs"]);
export const td = "px-3 py-2 align-top";

export function Sessions({ s, t, lang, pins }: { s: Sitrep; t: T; lang: Lang; pins: Pins }) {
  const version = usePace(s.to);
  const [ended, setEnded] = useState(false);
  const all = pinFirst([...s.sessions].sort((a, b) => RANK[kindOf(a)] - RANK[kindOf(b)] || b.toolCalls - a.toolCalls), pins.pinned, (x) => x.session);
  const list = ended ? all : all.filter((x) => !x.ended);
  const n = (x: number) => count(x, lang);
  return (
    <section aria-labelledby="sessions-title" className="py-6">
      <div className="flex flex-wrap items-baseline gap-4">
        <h1 id="sessions-title" className="text-2xl font-semibold">{t("tab.sessions")}</h1>
        <p className="text-sm text-stone">{t("sessions.count", { n: n(list.length) })}</p>
        <label className="ms-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={ended} onChange={(e) => setEnded(e.target.checked)} className="size-4 accent-ink" />
          {t("sessions.showEnded")}
        </label>
      </div>
      <div className="relative mt-4 overflow-x-auto rounded-lg border border-hairline">
        <table className="w-full text-sm">
          <thead className="border-b border-hairline bg-raised">
            <tr>{(["col.status", "col.project", "col.session", "col.model", "col.prompts", "col.tools", "col.failed", "col.files", "col.blocker", "col.cost"] as Key[]).map((k) => <th key={k} scope="col" className={`${th} ${NUM.has(k) ? "text-end" : "text-start"}`}>{t(k)}</th>)}<th scope="col" className={th}><span className="sr-only">{t("pins.title")}</span></th></tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {list.map((x) => {
              const kind = kindOf(x);
              return (
                <tr key={x.session}>
                  <td className={`${td} text-stone`}><Status kind={kind} word={t(`state.${kind}`)} /></td>
                  <td className={`${td} font-semibold`}><bdi>{x.project ?? t("notRecorded")}</bdi></td>
                  <td className={`${td} font-mono text-xs text-stone`}><bdi>{x.session.slice(0, 8)}</bdi></td>
                  <td className={td}><bdi>{x.model ?? t("notRecorded")}</bdi></td>
                  <td className={`${td} text-end tabular-nums`}>{n(x.prompts)}</td>
                  <td className={`${td} text-end tabular-nums`}>{n(x.toolCalls)}</td>
                  <td className={`${td} text-end tabular-nums`}>{n(x.toolFailures)}</td>
                  <td className={`${td} max-w-64 font-mono text-xs`}><bdi className="line-clamp-2">{x.filesChanged.join(", ")}</bdi></td>
                  <td className={`${td} max-w-64 text-stone`}><bdi>{x.blocker === undefined ? "" : blockerText(x.blocker, t)}</bdi></td>
                  <td className={`${td} tabular-nums text-stone`} title={x.cost === undefined ? undefined : x.cost.recorded ? t("cost.estimateNote") : x.cost.reason}>{x.cost?.recorded === true ? t("cost.estimate", { value: x.cost.value.toFixed(2) }) : t("notRecorded")}</td>
                  <td className={td}><SessionTools session={x.session} pins={pins} t={t} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <p className="p-4 text-sm text-stone">{t("rows.empty")}</p>}
      </div>
      <SessionLocks t={t} lang={lang} sessions={s.sessions} version={version} />
    </section>
  );
}
