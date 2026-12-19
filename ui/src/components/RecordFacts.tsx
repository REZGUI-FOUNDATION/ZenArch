// The track record of an agent or a role (P6-153): facts with their counts, in words. Never a grade, and never a
// colour alone: each fact is a label and a number, and an agent with too few finished tasks says it is new.
import { count } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { claimLines, roleWord } from "../lib/agent-words.ts";
import { recordLines } from "../lib/record-lines.ts";
import type { Reliability } from "../lib/register.ts";

export function RecordFacts({ r, t, lang }: { r: Reliability | undefined; t: T; lang: Lang }) {
  if (r === undefined) return null;
  return (
    <ul className="space-y-0.5 text-xs text-stone tabular-nums">
      {[...recordLines(r, t, lang), ...claimLines(r, t, lang)].map((line) => <li key={line}>{line}</li>)}
    </ul>
  );
}

/** The facts of each role, under the agents of every company. */
export function RoleRecords({ roles, t, lang }: { roles: readonly { role: string; agents: number; reliability: Reliability }[]; t: T; lang: Lang }) {
  if (roles.length === 0) return null;
  return (
    <section aria-labelledby="record-roles" className="mt-8">
      <h2 id="record-roles" className="text-lg font-semibold">{t("record.roles")}</h2>
      <p className="mt-1 text-sm text-stone">{t("record.rolesHint")} {t("record.proofApart")}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((x) => (
          <div key={x.role.toLowerCase()} className="rounded-lg border border-hairline p-3">
            <h3 className="text-sm font-semibold" title={x.role}><bdi>{roleWord(x.role, t)}</bdi></h3>
            <p className="text-xs text-stone tabular-nums">{t("record.agents", { n: count(x.agents, lang) })}</p>
            <div className="mt-1"><RecordFacts r={x.reliability} t={t} lang={lang} /></div>
          </div>
        ))}
      </div>
    </section>
  );
}
