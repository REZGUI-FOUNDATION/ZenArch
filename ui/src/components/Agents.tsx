// The Agents tab: each agent company with its agents, as the orchestrator last reported them, then the bots.
import type { AgentRow, Sitrep } from "../lib/api.ts";
import { clock, count } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { usePace } from "../hooks/usePace.ts";
import { useRegisterView } from "../hooks/useRegister.ts";
import { useRetry } from "../hooks/useRetry.ts";
import { postHealth, RETRY } from "../lib/health.ts";
import type { Live } from "../hooks/useLive.ts";
import { companyAgentId } from "../lib/register.ts";
import { nativeWord, roleWord } from "../lib/agent-words.ts";
import { NUM, th, td } from "./Sessions.tsx";
import { Beat, Bots } from "./Bots.tsx";
import { LeadWord } from "./LeadMark.tsx";
import { CloudAgents } from "./CloudAgents.tsx";
import { GatewayPanel } from "./GatewayPanel.tsx";
import { ConnState, RetryButton } from "./LinkState.tsx";
import { Missions } from "./Missions.tsx";
import { ConnectRepoLine } from "./ConnectRepoLine.tsx";
import { RecordFacts, RoleRecords } from "./RecordFacts.tsx";
import { ColumnsToggle } from "./ColumnsToggle.tsx";
import { Shape, Status } from "./Status.tsx";
import { useState } from "react";

const kindOf = (a: AgentRow) => (a.needsYou ? "needs" : a.state);

/** An orchestrator that does not answer, with the same word and Retry as every connection (P6-109). Retry asks it again now. */
function Lost({ part, name, since, live, t }: { part: string; name: string; since: string; live: Pick<Live, "health" | "onHealth">; t: T }) {
  const [asked, retry] = useRetry(async () => { const r = await postHealth(RETRY, { part }); if (r.health !== undefined) live.onHealth(r.health); });
  return (
    <span className="flex flex-wrap items-center gap-2 self-center text-sm font-normal">
      <ConnState phase="lost" more={since} t={t} />
      {live.health?.parts.some((p) => p.part === part) === true && <RetryButton asked={asked} onRetry={retry} about={name} t={t} />}
    </span>
  );
}

/** A paired phone gets no health and has no route to ask again, so it shows the state alone. */
export function Agents({ s, t, lang, live: link, pc }: { s: Sitrep; t: T; lang: Lang; live: Pick<Live, "health" | "onHealth">; /** The wide page on the PC: only there a lead is named (P6-124). */ pc: boolean }) {
  const n = (x: number) => count(x, lang);
  const [all, setAll] = useState(false);
  const version = usePace(s.to);
  const { rows: register, roles } = useRegisterView(version);
  const leads = pc ? [...register.values()].filter((r) => r.kind === "session" && r.mayLead && !r.ended) : [];
  return (
    <section aria-labelledby="agents-title" className="fit-table py-6" data-all={all ? "true" : undefined}>
      <div className="flex flex-wrap items-baseline gap-4"><h1 id="agents-title" className="text-2xl font-semibold">{t("tab.agents")}</h1>{s.agents.length > 0 && <ColumnsToggle on={all} onChange={setAll} t={t} />}</div>
      {leads.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">{t("lead.sessions")}
          {leads.map((r) => <span key={r.id} className="inline-flex items-center gap-1.5"><a href="#sessions" className="underline underline-offset-2 hover:text-torii"><bdi>{r.project ?? r.id.slice(8, 16)}</bdi></a><LeadWord t={t} /></span>)}
        </p>
      )}
      {s.agents.length === 0 && <p className="mt-3 text-stone">{t("agents.none")}</p>}
      {s.agents.map((c) => {
        const live = c.agents.filter((a) => !a.ended);
        return (
          <div key={`${c.source}:${c.company}`} className="mt-6">
            <h2 className="flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">
              <bdi>{c.companyName ?? c.company}</bdi>
              <span className="text-sm font-normal text-stone">{t("report.company", { n: n(live.length) })}</span>
              <span className="text-sm font-normal text-stone">{t("report.seen", { time: clock(c.seenAt, lang) })}</span>
              {c.unreachableSince !== undefined && <Lost part={`adapter:${c.source}`} name={c.companyName ?? c.company} since={t("report.unreachable", { time: clock(c.unreachableSince, lang) })} live={link} t={t} />}
              {c.pendingApprovals > 0 && <span className="ms-auto text-sm"><Status kind="needs" word={c.pendingApprovals === 1 ? t("reason.approvalsOne") : t("reason.approvals", { n: n(c.pendingApprovals) })} /></span>}
            </h2>
            <div className="relative mt-2 overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-sm" data-cols="agents">
                <thead className="border-b border-hairline bg-raised">
                  <tr>{(["col.status", "col.agent", "col.role", "col.native", "col.issues", "col.runs", "col.queue", "col.heartbeat", "record.col", "col.error"] as Key[]).map((k) => <th key={k} scope="col" className={`${th} ${NUM.has(k) || k === "col.queue" ? "text-end" : "text-start"}`}>{t(k)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {live.map((a) => {
                    const reg = register.get(companyAgentId(c.company, a.agent));
                    const seen = a.lastHeartbeatAt !== undefined ? clock(a.lastHeartbeatAt, lang) : t("notRecorded");
                    return (
                    <tr key={a.agent}>
                      <td className={`${td} text-stone`}>{c.unreachableSince !== undefined && !a.needsYou
                        ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Shape kind="unknown" /><span>{t("link.agentUnknown")}</span></span>
                        : <Status kind={kindOf(a)} word={a.paused ? `${t(`state.${kindOf(a)}`)}, ${t("state.paused")}` : t(`state.${kindOf(a)}`)} />}</td>
                      <td className={`${td} font-semibold`}><bdi>{a.name}</bdi>{pc && reg?.mayLead === true && <> <LeadWord t={t} /></>}</td>
                      <td className={td} title={a.role}><bdi>{roleWord(a.role, t)}</bdi></td>
                      <td className={`${td} text-xs text-stone`} title={a.nativeStatus}><bdi>{nativeWord(a.nativeStatus, t)}</bdi></td>
                      <td className={`${td} text-end tabular-nums`}>{n(a.openIssues)}</td>
                      <td className={`${td} text-end tabular-nums`}>{n(a.liveRuns)}</td>
                      <td className={`${td} text-end tabular-nums`}>{reg === undefined ? "" : n(reg.queue)}</td>
                      <td className={`${td} text-stone`}>{reg === undefined || a.lastHeartbeatAt === undefined ? seen : <Beat beat={reg.heartbeat} word={`${t(`beat.${reg.heartbeat}`)}${lang === "ar" ? "، " : ", "}${seen}`} />}</td>
                      <td className={td}><RecordFacts r={reg?.reliability} t={t} lang={lang} /></td>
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
      {pc && <ConnectRepoLine t={t} />}
      <CloudAgents t={t} lang={lang} />
      {pc && <GatewayPanel t={t} />}
      <Missions t={t} lang={lang} />
      <RoleRecords roles={roles} t={t} lang={lang} />
      <Bots t={t} lang={lang} register={register} version={version} />
    </section>
  );
}
