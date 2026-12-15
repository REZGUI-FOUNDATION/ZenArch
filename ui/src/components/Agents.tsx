// The Agents tab: each agent company with its agents, as the orchestrator last reported them.
import type { AgentRow, Sitrep } from "../lib/api.ts";
import { clock, count } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { useRegister } from "../hooks/useRegister.ts";
import { companyAgentId } from "../lib/register.ts";
import type { Heartbeat } from "../lib/register.ts";
import { NUM, th, td } from "./Sessions.tsx";
import { Shape, Status } from "./Status.tsx";

const kindOf = (a: AgentRow) => (a.needsYou ? "needs" : a.state);

/** The heartbeat as a shape and a word (the colour never comes alone): live filled, quiet hollow, gone none. */
function Beat({ beat, word }: { beat: Heartbeat; word: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {beat === "live" && <Shape kind="working" />}
      {beat === "quiet" && <Shape kind="idle" />}
      <span>{word}</span>
    </span>
  );
}

export function Agents({ s, t, lang }: { s: Sitrep; t: T; lang: Lang }) {
  const n = (x: number) => count(x, lang);
  const register = useRegister(s.to);
  return (
    <section aria-labelledby="agents-title" className="py-6">
      <h1 id="agents-title" className="text-2xl font-semibold">{t("tab.agents")}</h1>
      {s.agents.length === 0 && <p className="mt-3 text-stone">{t("agents.none")}</p>}
      {s.agents.map((c) => {
        const live = c.agents.filter((a) => !a.ended);
        return (
          <div key={`${c.source}:${c.company}`} className="mt-6">
            <h2 className="flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">
              <bdi>{c.companyName ?? c.company}</bdi>
              <span className="text-sm font-normal text-stone">{t("report.company", { n: n(live.length) })}</span>
              <span className="text-sm font-normal text-stone">{t("report.seen", { time: clock(c.seenAt, lang) })}</span>
              {c.unreachableSince !== undefined && <span className="text-sm font-normal"><Status kind="stuck" word={t("report.unreachable", { time: clock(c.unreachableSince, lang) })} /></span>}
              {c.pendingApprovals > 0 && <span className="ms-auto text-sm"><Status kind="needs" word={c.pendingApprovals === 1 ? t("reason.approvalsOne") : t("reason.approvals", { n: n(c.pendingApprovals) })} /></span>}
            </h2>
            <div className="mt-2 overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-sm">
                <thead className="border-b border-hairline bg-raised">
                  <tr>{(["col.status", "col.agent", "col.role", "col.native", "col.issues", "col.runs", "col.queue", "col.heartbeat", "col.error"] as Key[]).map((k) => <th key={k} scope="col" className={`${th} ${NUM.has(k) || k === "col.queue" ? "text-end" : "text-start"}`}>{t(k)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {live.map((a) => {
                    const reg = register.get(companyAgentId(c.company, a.agent));
                    const seen = a.lastHeartbeatAt !== undefined ? clock(a.lastHeartbeatAt, lang) : t("notRecorded");
                    return (
                    <tr key={a.agent}>
                      <td className={`${td} text-stone`}><Status kind={kindOf(a)} word={a.paused ? `${t(`state.${kindOf(a)}`)}, ${t("state.paused")}` : t(`state.${kindOf(a)}`)} /></td>
                      <td className={`${td} font-semibold`}><bdi>{a.name}</bdi></td>
                      <td className={td}><bdi>{a.role ?? ""}</bdi></td>
                      <td className={`${td} font-mono text-xs text-stone`}><bdi>{a.nativeStatus}</bdi></td>
                      <td className={`${td} text-end tabular-nums`}>{n(a.openIssues)}</td>
                      <td className={`${td} text-end tabular-nums`}>{n(a.liveRuns)}</td>
                      <td className={`${td} text-end tabular-nums`}>{reg === undefined ? "" : n(reg.queue)}</td>
                      <td className={`${td} text-stone`}>{reg === undefined || a.lastHeartbeatAt === undefined ? seen : <Beat beat={reg.heartbeat} word={`${t(`beat.${reg.heartbeat}`)}${lang === "ar" ? "، " : ", "}${seen}`} />}</td>
                      <td className={`${td} max-w-80 text-stone`}><bdi className="line-clamp-2">{a.error ?? ""}</bdi></td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </section>
  );
}
