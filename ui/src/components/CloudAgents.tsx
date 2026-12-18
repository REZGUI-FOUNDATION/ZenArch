// "Cloud agents" in the Agents tab (P5-056): the agents of each shared agents repo the human named, beside the local
// sessions. Names and roles come from the repo, so they are text in <bdi>, never HTML. Shown only when a repo is named.
import { ExternalLink, RotateCw } from "lucide-react";
import { useAgentsRepo } from "../hooks/useAgentsRepo.ts";
import { useRetry } from "../hooks/useRetry.ts";
import { byScope, day, fileUrl, hasRepos, platformUrl } from "../lib/agents-repo.ts";
import type { Agent, RepoView } from "../lib/agents-repo.ts";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { Domains, IssueList } from "./Cockpit.tsx";
import { NewReadyTask } from "./RepoAct.tsx";
import { Shape, Status } from "./Status.tsx";

const link = "inline-flex items-center gap-1.5 underline underline-offset-2 hover:text-torii max-sm:min-h-11 max-sm:items-center";

function Access({ a, t, lang }: { a: Agent; t: T; lang: Lang }) {
  if (a.access.length === 0) return <p className="text-stone">{t("cloud.accessNone")}</p>;
  const ok = a.access.filter((x) => x.status === "verified").length;
  return (
    <details>
      <summary className="cursor-pointer max-sm:min-h-11 max-sm:py-2">{t("cloud.access", { v: ok, n: a.access.length })}</summary>
      <ul className="mt-1 grid gap-1">
        {a.access.map((x) => (
          <li key={x.resource} className="flex flex-wrap items-center gap-x-2">
            <Shape kind={x.status === "verified" ? "done" : "unknown"} />
            <bdi>{x.resource}</bdi>
            <span className="text-stone">{t(`cloud.${x.status}`)}{x.testedOn === undefined ? "" : `, ${t("cloud.tested", { date: day(x.testedOn, lang) })}`}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

// A stalled agent stands out (warning shape and word); a manual one or one we cannot tell stays quiet.
function Health({ h, t }: { h: Agent["health"]; t: T }) {
  return h === "stalled" || h === "ok" ? <Status kind={h === "ok" ? "done" : "stuck"} word={t(`cloud.h.${h}`)} /> : <span className="text-xs text-stone">{t(`cloud.h.${h}`)}</span>;
}

function Card({ repo, a, t, lang }: { repo: string; a: Agent; t: T; lang: Lang }) {
  return (
    <li className="grid content-start gap-1.5 rounded-lg border border-hairline bg-raised p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <bdi className="text-base font-semibold">{a.name}</bdi>
        <Status kind={a.registered ? "done" : "idle"} word={t(a.registered ? "cloud.registered" : "cloud.waiting")} />
      </div>
      <p className="flex flex-wrap items-center gap-x-3"><Health h={a.health} t={t} />{a.cost !== undefined && <span className="text-xs text-stone">{t("cloud.cost", { v: a.cost })}</span>}</p>
      <p className="line-clamp-3 text-stone"><bdi>{[a.platform, a.role].filter(Boolean).join(" · ")}</bdi></p>
      {a.reportsTo !== undefined && <p>{t("cloud.reports")}: <bdi>{a.reportsTo}</bdi></p>}
      {a.listens !== undefined && <p>{a.listens ? t(a.interval === undefined ? "cloud.listens" : "cloud.listensEvery", { v: a.interval ?? "" }) : t("cloud.listensNo")}</p>}
      <p>{t("cloud.seen")}: <span className="tabular-nums">{a.lastSeen === undefined ? t("notRecorded") : day(a.lastSeen, lang)}</span></p>
      <Access a={a} t={t} lang={lang} />
      {platformUrl(a.platform) !== undefined && <a href={platformUrl(a.platform)} target="_blank" rel="noopener noreferrer" className={`${link} justify-self-start`}>{t("cloud.open")}<ExternalLink size={13} aria-hidden className="rtl:-scale-x-100" /></a>}
      {a.card !== undefined && <a href={fileUrl(repo, a.card)} target="_blank" rel="noreferrer" className={`${link} justify-self-start`}>{t("cloud.card")}<ExternalLink size={13} aria-hidden className="rtl:-scale-x-100" /></a>}
    </li>
  );
}

const SAD = { lost: "stuck", "no-gh": "idle", "not-signed-in": "idle" } as const;

function Repo({ r, t, lang }: { r: RepoView; t: T; lang: Lang }) {
  return (
    <div className="mt-4">
      <h3 className="flex flex-wrap items-baseline gap-x-3 font-semibold">
        <bdi>{r.repo}</bdi>
        {r.readAt !== undefined && <span className="text-sm font-normal text-stone">{t("cloud.read", { time: clock(r.readAt, lang) })}</span>}
      </h3>
      {r.state !== "ok" && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm" role="status">
          <Status kind={SAD[r.state]} word={t(`cloud.w.${r.state}`)} />
          <span className="text-stone">{r.state === "lost" ? t(r.readAt === undefined ? "cloud.s.lostNever" : "cloud.s.lost", r.readAt === undefined ? {} : { time: clock(r.readAt, lang) }) : t(`cloud.s.${r.state}`)}</span>
        </p>
      )}
      {r.state === "ok" && r.agents.length === 0 && <p className="mt-1 text-sm text-stone">{t("cloud.none")}</p>}
      {byScope(r.agents).map((g) => (
        <section key={g.scope} aria-label={t(`cloud.scope.${g.scope}`)} className="mt-3">
          <h4 className="text-sm font-semibold text-stone">{t(`cloud.scope.${g.scope}`)}</h4>
          <ul className="mt-1 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{g.agents.map((a) => <Card key={a.key} repo={r.repo} a={a} t={t} lang={lang} />)}</ul>
        </section>
      ))}
      <Domains rows={r.domains} t={t} />
      <IssueList repo={r.repo} kind="ready" issues={r.ready} t={t} />
      <IssueList repo={r.repo} kind="proposals" issues={r.proposals} t={t} />
    </div>
  );
}

export function CloudAgents({ t, lang }: { t: T; lang: Lang }) {
  const { repos, refresh } = useAgentsRepo();
  const [asked, retry] = useRetry(refresh);
  if (!hasRepos(repos)) return null;
  return (
    <section aria-labelledby="cloud-title" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cloud-title" className="text-lg font-semibold">{t("cloud.title")}</h2>
        <button type="button" onClick={retry} disabled={asked} className="flex min-h-9 items-center gap-2 rounded-md border border-strong px-3 py-1.5 text-sm transition-transform duration-150 ease-out hover:border-ink active:scale-[0.97] disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100 max-sm:min-h-11">
          <RotateCw size={15} strokeWidth={2} aria-hidden />{t(asked ? "cloud.refreshing" : "cloud.refresh")}
        </button>
      </div>
      <p className="mt-1 text-sm text-stone">{t("cloud.hint")}</p>
      <NewReadyTask repos={repos.map((r) => r.repo)} t={t} />
      {repos.map((r) => <Repo key={r.repo} r={r} t={t} lang={lang} />)}
    </section>
  );
}
