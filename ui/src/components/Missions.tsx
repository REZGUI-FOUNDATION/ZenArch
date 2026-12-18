// The Missions panel (P5-057): one kanban per mission of the shared agents repos, in three columns (stacked on a phone).
// Everything comes from the repo as text (<bdi>); links to the file are built here. Shown only when a repo has a mission.
import { ExternalLink } from "lucide-react";
import { useAgentsRepo } from "../hooks/useAgentsRepo.ts";
import { byColumn, day, escalates, fileUrl } from "../lib/agents-repo.ts";
import type { Column, MissionTask } from "../lib/agents-repo.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { Status } from "./Status.tsx";

const COLUMNS: readonly Column[] = ["claim", "progress", "done"];
const link = "inline-flex items-center gap-1.5 underline underline-offset-2 hover:text-torii max-sm:min-h-11";
const Out = () => <ExternalLink size={13} aria-hidden className="rtl:-scale-x-100" />;

function Card({ repo, path, k, t, lang }: { repo: string; path: string; k: MissionTask; t: T; lang: Lang }) {
  return (
    <li className="grid gap-1 rounded-lg border border-hairline bg-raised p-3 text-sm">
      <a href={fileUrl(repo, path, k.line)} target="_blank" rel="noreferrer" aria-label={t("mission.open", { id: k.id })} className={`${link} justify-self-start font-mono text-xs`}><bdi>{k.id}</bdi><Out /></a>
      <bdi className="font-semibold">{k.title}</bdi>
      <p className="text-stone">{k.owner === undefined ? t("mission.noOwner") : t("mission.owner", { who: k.owner })}</p>
      {k.review !== undefined && (escalates(k)
        ? <Status kind="stuck" word={t("mission.escalate", { n: k.review.cycle, of: k.review.of })} />
        : <p className="tabular-nums text-stone">{t("mission.review", { n: k.review.cycle, of: k.review.of })}</p>)}
      {k.updated !== undefined && <p className="text-xs text-stone">{t("mission.updated", { date: day(k.updated, lang) })}</p>}
    </li>
  );
}

export function Missions({ t, lang }: { t: T; lang: Lang }) {
  const { repos } = useAgentsRepo();
  const all = (repos ?? []).flatMap((r) => r.missions.map((m) => ({ repo: r.repo, m })));
  if (all.length === 0) return null;
  return (
    <section aria-labelledby="missions-title" className="mt-8">
      <h2 id="missions-title" className="text-lg font-semibold">{t("mission.title")}</h2>
      {all.map(({ repo, m }) => {
        const cols = byColumn(m.tasks);
        return (
          <div key={`${repo}:${m.path}`} className="mt-4">
            <h3 className="flex flex-wrap items-baseline gap-x-3 font-semibold">
              <bdi>{m.name}</bdi><span className="text-sm font-normal text-stone"><bdi>{repo}</bdi></span>
              <a href={fileUrl(repo, m.path)} target="_blank" rel="noreferrer" className={`${link} text-sm font-normal`}>{t("mission.file")}<Out /></a>
            </h3>
            {m.tasks.length === 0 && <p className="mt-1 text-sm text-stone">{t("mission.noTasks")}</p>}
            {m.tasks.length > 0 && (
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {COLUMNS.map((c) => (
                  <section key={c} aria-label={t(`mission.col.${c}`)} className="grid content-start gap-2">
                    <h4 className="text-sm text-stone">{t(`mission.col.${c}`)} <span className="tabular-nums">{cols[c].length}</span></h4>
                    {cols[c].length === 0 ? <p className="rounded-lg border border-dashed border-hairline p-3 text-sm text-stone">{t("mission.empty")}</p>
                      : <ul className="grid gap-2">{cols[c].map((k) => <Card key={k.id} repo={repo} path={m.path} k={k} t={t} lang={lang} />)}</ul>}
                  </section>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
