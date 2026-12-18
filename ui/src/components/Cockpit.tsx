// The cockpit lists of a shared agents repo (P5-067): Domains, Ready and Proposals. Everything from the repo is text in
// <bdi>; links are built here from the validated repo. The write controls (Comment, Claim) stay off the phone.
import { ExternalLink } from "lucide-react";
import type { Domain, ListedIssue } from "../lib/agents-repo.ts";
import type { T } from "../lib/i18n.ts";
import { BoardAct } from "./RepoAct.tsx";

const cell = "px-2 py-1 text-start align-top";

export function Domains({ rows, t }: { rows: readonly Domain[]; t: T }) {
  if (rows.length === 0) return null;
  const heads = ["domain", "scope", "owner", "executors", "reports"] as const;
  return (
    <section aria-label={t("cockpit.domains")} className="mt-4">
      <h4 className="text-sm font-semibold text-stone">{t("cockpit.domains")}</h4>
      <div className="mt-1 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead><tr className="border-b border-hairline text-stone">{heads.map((h) => <th key={h} scope="col" className={`${cell} font-normal`}>{t(`cockpit.h.${h}`)}</th>)}</tr></thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.domain} className="border-b border-hairline">
                <th scope="row" className={`${cell} font-semibold`}><bdi>{d.domain}</bdi></th>
                <td className={cell}><bdi>{d.scope ?? "-"}</bdi></td>
                <td className={cell}><bdi>{d.owner ?? "-"}</bdi></td>
                <td className={cell}><bdi>{d.executors === "all" ? t("cockpit.all") : d.executors.join(", ") || "-"}</bdi></td>
                <td className={cell}><bdi>{d.reportsTo ?? "-"}</bdi></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The open Issues labelled `ready` or `proposal`: title, labels, assignees, the link, and Comment and Claim. */
export function IssueList({ repo, kind, issues, t }: { repo: string; kind: "ready" | "proposals"; issues: readonly ListedIssue[]; t: T }) {
  if (issues.length === 0) return null;
  return (
    <section aria-label={t(`cockpit.${kind}`)} className="mt-4">
      <h4 className="text-sm font-semibold text-stone">{t(`cockpit.${kind}`)}</h4>
      <ul className="mt-1 grid gap-2 sm:grid-cols-2">
        {issues.map((i) => (
          <li key={i.number} className="rounded-lg border border-hairline bg-raised p-3 text-sm">
            <a href={i.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 hover:text-torii max-sm:min-h-11">
              <bdi>{i.title}</bdi><ExternalLink size={13} aria-hidden className="shrink-0 rtl:-scale-x-100" />
            </a>
            <p className="mt-1 text-xs text-stone"><bdi>#{i.number}</bdi>{i.labels.map((l) => <span key={l}> · <bdi>{l}</bdi></span>)}</p>
            <p className="text-xs text-stone">{i.assignees.length === 0 ? t("cockpit.unassigned") : t("cockpit.assignedTo", { who: i.assignees.join(", ") })}</p>
            <BoardAct repo={repo} number={i.number} t={t} words={["act.comment", "act.claim"]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
