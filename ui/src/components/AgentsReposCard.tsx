// Settings card (P5-060): the agents repos ZenArch reads. Names only; saved on the server, human only, audited.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { MAX_REPOS, readNames, REPO_NAME, saveNames } from "../lib/agents-repo-names.ts";
import type { T } from "../lib/i18n.ts";
import { RepoAlertsSwitch } from "./RepoAlertsSwitch.tsx";

export function AgentsReposCard({ t, onPair }: { t: T; onPair?: () => void }) {
  const [names, setNames] = useState<string[]>();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  useEffect(() => { void readNames().then(setNames); }, []);
  if (names === undefined) return null;
  const name = typed.trim();
  const problem = name === "" ? undefined : !REPO_NAME.test(name) ? t("agentsRepos.bad") : names.length >= MAX_REPOS && !names.includes(name) ? t("agentsRepos.full", { max: MAX_REPOS }) : undefined;
  const save = async (next: string[]): Promise<void> => {
    setBusy(true);
    const r = await saveNames(next);
    setBusy(false);
    if (r.ok) { setNames(r.names); setTyped(""); }
    setNote(r.ok ? { bad: false, text: t("agentsRepos.saved") } : { bad: true, text: t("agentsRepos.failed") });
  };
  const add = (e: FormEvent) => { e.preventDefault(); if (name !== "" && problem === undefined) void save([...new Set([...names, name])]); };
  return (
    <section aria-labelledby="agents-repos-title" className="border-b border-hairline py-5">
      <h2 id="agents-repos-title" className="font-semibold">{t("agentsRepos.title")}</h2>
      <p className="mt-2 text-sm text-stone">{t("agentsRepos.hint")}</p>
      {names.length === 0 ? <p className="mt-3 text-sm text-stone">{t("agentsRepos.none")}</p> : (
        <ul className="mt-3 divide-y divide-hairline">
          {names.map((n) => (
            <li key={n} className="flex items-center gap-3 py-2">
              <bdi dir="ltr" className="min-w-0 flex-1 break-all text-sm">{n}</bdi>
              <button type="button" disabled={busy} aria-label={t("agentsRepos.removeOf", { name: n })} onClick={() => void save(names.filter((x) => x !== n))}
                className="min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50">{t("agentsRepos.remove")}</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-3 flex flex-wrap items-center gap-3">
        <label htmlFor="agents-repo-name" className="sr-only">{t("agentsRepos.label")}</label>
        <input id="agents-repo-name" dir="ltr" value={typed} placeholder="owner/name" onChange={(e) => { setTyped(e.target.value); setNote(undefined); }}
          className="w-64 rounded-md border border-strong bg-paper px-2 py-1.5 text-sm" />
        <button type="submit" disabled={busy || name === "" || problem !== undefined}
          className="min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50">{t("agentsRepos.add")}</button>
      </form>
      {(problem ?? note?.text) !== undefined && <p role={problem !== undefined || note?.bad ? "alert" : "status"} className={`mt-2 text-sm ${problem !== undefined || note?.bad ? "text-torii" : ""}`}>{problem ?? note?.text}</p>}
      <RepoAlertsSwitch t={t} onPair={onPair} />
    </section>
  );
}
