// The Sessions tab: every agent session of the last 24 hours, live ones first. Ended ones read "Done".
import { blockerText } from "../lib/server-text.ts";
import { useCallback, useState } from "react";
import type { Sitrep, SitrepSession } from "../lib/api.ts";
import { count, duration } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { pinFirst } from "../lib/pins.ts";
import type { Pins } from "../lib/pins.ts";
import { usePace } from "../hooks/usePace.ts";
import { useRegister } from "../hooks/useRegister.ts";
import { sessionId, takeLeadWanted } from "../lib/lead-mark.ts";
import { LeadButton, LeadWord } from "./LeadMark.tsx";
import type { Said } from "./LeadMark.tsx";
import { SessionLocks } from "./SessionLocks.tsx";
import { SessionTools } from "./SessionTools.tsx";
import { ProtectionBadge } from "./ProtectionBadge.tsx";
import { ColumnsToggle } from "./ColumnsToggle.tsx";
import { Status } from "./Status.tsx";
import { ReplayButton } from "./Timeline.tsx";

const RANK = { needs: 0, stuck: 1, working: 2, idle: 3, done: 4 } as const;
const kindOf = (x: SitrepSession) => (x.ended ? "done" : x.ask ? "needs" : x.state);
/** Live, quiet, unknown, gone (P6-152). A row the register does not list yet counts as live, so the order holds while it loads. */
const BEAT = { live: 0, quiet: 1, unknown: 2, "probably-closed": 3, gone: 4 } as const;
export const th = "px-3 py-2 text-xs font-normal text-stone";
export const NUM = new Set<Key>(["col.prompts", "col.tools", "col.failed", "col.issues", "col.runs"]);
export const td = "px-3 py-2 align-top";

/** "Unknown, last signal 20 min ago", or "no signal yet". */
function unknownWord(last: string | undefined, now: number, lang: Lang, t: T): string {
  const at = last === undefined ? Number.NaN : Date.parse(last);
  return Number.isNaN(at) ? t("beat.unknownNone") : t("beat.unknownSince", { d: duration(now - at, lang) });
}

export function Sessions({ s, t, lang, pins, pc }: { s: Sitrep; t: T; lang: Lang; pins: Pins; /** The wide page on the PC: only there a session is marked as lead (P6-124). */ pc: boolean }) {
  const version = usePace(s.to);
  const [marks, setMarks] = useState(0);
  const [said, setSaid] = useState<Said>();
  const [where] = useState(takeLeadWanted);
  const title = useCallback((el: HTMLElement | null) => { 
    if (!where || el === null) return;
    el.focus({ preventScroll: true });
    requestAnimationFrame(() => el.scrollIntoView({ block: "start" })); // after App took the new place to its top
  }, [where]);
  const register = useRegister(`${version}:${marks}`);
  const isLead = (x: SitrepSession) => pc && register.get(sessionId(x.session))?.mayLead === true;
  const [ended, setEnded] = useState(false);
  const [all_, setAll] = useState(false);
  const beatOf = (x: SitrepSession) => (x.ended ? "gone" : (register.get(sessionId(x.session))?.heartbeat ?? "live"));
  // A session that waits for you stays first; then live, quiet, unknown and gone rows, each by state.
  const all = pinFirst([...s.sessions].sort((a, b) => Number(kindOf(a) !== "needs") - Number(kindOf(b) !== "needs") || BEAT[beatOf(a)] - BEAT[beatOf(b)] || RANK[kindOf(a)] - RANK[kindOf(b)] || b.toolCalls - a.toolCalls), pins.pinned, (x) => x.session);
  const list = ended ? all : all.filter((x) => !x.ended);
  const n = (x: number) => count(x, lang);
  return (
    <section aria-labelledby="sessions-title" className="fit-table py-6" data-all={all_ ? "true" : undefined}>
      <div className="flex flex-wrap items-baseline gap-4">
        <h1 id="sessions-title" ref={title} tabIndex={-1} className="scroll-mt-28 text-2xl font-semibold">{t("tab.sessions")}</h1>
        <p className="text-sm text-stone">{t("sessions.count", { n: n(list.length) })}</p>
        <label className="ms-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={ended} onChange={(e) => setEnded(e.target.checked)} className="size-4 accent-ink" />
          {t("sessions.showEnded")}
        </label>
        <ColumnsToggle on={all_} onChange={setAll} t={t} />
      </div>
      {pc && <p role={said?.bad === true ? "alert" : "status"} className={`mt-2 text-sm empty:hidden ${said?.bad === true ? "text-torii" : ""}`}>{said?.text ?? (where ? t(list.some((x) => !x.ended) ? "lead.where" : "lead.whereNone") : "")}</p>}
      <div className="relative mt-4 overflow-x-auto rounded-lg border border-hairline">
        <table className="w-full text-sm" data-cols="sessions">
          <thead className="border-b border-hairline bg-raised">
            <tr>{(["col.status", "col.project", "col.session", "col.model", "col.prompts", "col.tools", "col.failed", "col.files", "col.blocker", "col.cost"] as Key[]).map((k) => <th key={k} scope="col" className={`${th} ${NUM.has(k) ? "text-end" : "text-start"}`}>{t(k)}</th>)}<th scope="col" className={th}><span className="sr-only">{t("pins.title")}</span></th></tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {list.map((x) => {
              const kind = kindOf(x);
              return (
                <tr key={x.session}>
                  <td className={`${td} text-stone`}><Status kind={kind} word={t(`state.${kind}`)} />{!x.ended && register.get(sessionId(x.session))?.heartbeat === "probably-closed" && <div className="max-w-56 text-xs">{t("beat.probablyClosedWhy")}</div>}{!x.ended && kind !== "needs" && register.get(sessionId(x.session))?.heartbeat === "unknown" && <div className="text-xs" title={t("beat.unknownWhy")}>{unknownWord(register.get(sessionId(x.session))?.lastSignal, Date.parse(s.to), lang, t)}</div>}{!x.ended && <div><ProtectionBadge p={register.get(sessionId(x.session))?.protection} name={x.project ?? x.session.slice(0, 8)} t={t} className="-ms-1.5" /></div>}</td>
                  <td className={`${td} font-semibold`}><bdi>{x.project ?? t("notRecorded")}</bdi>{isLead(x) && <> <LeadWord t={t} /></>}</td>
                  <td className={`${td} font-mono text-xs text-stone`}><bdi>{x.session.slice(0, 8)}</bdi>
                    {/* At the start of the row: the end of it lies outside a 1024 px window. */}
                    {pc && (!x.ended || isLead(x)) && <LeadButton session={x.session} name={`${x.project ?? t("notRecorded")} ${x.session.slice(0, 8)}`} lead={isLead(x)} onSaid={(v) => { setSaid(v); setMarks((m) => m + 1); }} t={t} />}</td>
                  <td className={td}><bdi>{x.model ?? t("notRecorded")}</bdi></td>
                  <td className={`${td} text-end tabular-nums`}>{n(x.prompts)}</td>
                  <td className={`${td} text-end tabular-nums`}>{n(x.toolCalls)}</td>
                  <td className={`${td} text-end tabular-nums`}>{n(x.toolFailures)}</td>
                  <td className={`${td} max-w-64 font-mono text-xs`}><bdi className="line-clamp-2">{x.filesChanged.join(", ")}</bdi></td>
                  <td className={`${td} max-w-64 text-stone`}><bdi>{x.blocker === undefined ? "" : blockerText(x.blocker, t)}</bdi></td>
                  <td className={`${td} tabular-nums text-stone`} title={x.cost === undefined ? undefined : x.cost.recorded ? t("cost.estimateNote") : x.cost.reason}>{x.cost?.recorded === true ? t("cost.estimate", { value: x.cost.value.toFixed(2) }) : t("notRecorded")}</td>
                  <td className={td}><span className="inline-flex items-center gap-1"><SessionTools session={x.session} pins={pins} t={t} /><ReplayButton subject={{ session: x.session }} t={t} lang={lang} /></span></td>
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
