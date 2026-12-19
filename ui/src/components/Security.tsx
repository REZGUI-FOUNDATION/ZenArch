// Security & audit (viewer): how this server is locked down, and the audit log with its chain check.
import { useEffect, useState } from "react";
import { auditWhat, auditWho } from "../lib/audit-words.ts";
import { clock, count } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { readOffered } from "../lib/offered.ts";
import { th, td } from "./Sessions.tsx";
import { Status } from "./Status.tsx";

interface Entry { seq: number; ts: string; actor: string; action: string; target?: string }
interface View { verify: { ok: true; count: number; breaks?: { file: string; line: number; segment: string }[] } | { ok: false; count: number; day: string; line: number; reason: string }; entries: Entry[] }

// Facts of the server code (src/server/guard.ts and http.ts), not settings.
const FACTS: Key[] = ["security.local", "security.readOnly", "security.token", "security.csp", "security.noTelemetry"];

export function Security({ t, lang, version }: { t: T; lang: Lang; version: string }) {
  const [view, setView] = useState<View | "error">();
  useEffect(() => {
    let alive = true;
    readOffered("/api/audit")
      .then((r) => (r.ok ? (r.json() as Promise<View>) : Promise.reject(new Error(String(r.status)))))
      .then((v) => alive && setView(v), () => alive && setView("error"));
    return () => { alive = false; };
  }, [version]);
  return (
    <section aria-labelledby="security-title" className="max-w-5xl py-6 [&_li_span]:whitespace-normal [&_p_span]:whitespace-normal">
      <h1 id="security-title" className="text-2xl font-semibold">{t("tab.security")}</h1>
      <h2 className="mt-6 font-semibold">{t("security.server")}</h2>
      <ul className="mt-2 divide-y divide-hairline border-y border-hairline text-sm">
        {FACTS.map((k) => <li key={k} className="py-2"><Status kind="done" word={t(k)} /></li>)}
      </ul>
      <h2 className="mt-8 font-semibold">{t("security.audit")}</h2>
      {view === undefined && <p className="mt-2 text-sm text-stone">{t("link.word.connecting")}</p>}
      {view === "error" && <p className="mt-2 text-sm">{t("security.unreadable")}</p>}
      {view !== undefined && view !== "error" && (
        <>
          <p className="mt-2 text-sm">
            {view.verify.ok && view.verify.breaks !== undefined
              ? <Status kind="stuck" word={t("security.chainExplained", { n: count(view.verify.count, lang), breaks: count(view.verify.breaks.length, lang), file: view.verify.breaks.at(-1)!.file, line: view.verify.breaks.at(-1)!.line })} />
              : view.verify.ok
              ? <Status kind="done" word={t("security.chainOk", { n: count(view.verify.count, lang) })} />
              : <Status kind="stuck" word={t("security.chainBroken", { day: view.verify.day, line: view.verify.line, reason: view.verify.reason })} />}
          </p>
          {view.entries.length === 0 ? <p className="mt-2 text-sm text-stone">{t("security.empty")}</p> : (
            <div className="relative mt-3 overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-sm">
                <thead className="border-b border-hairline bg-raised">
                  <tr>{(["col.time", "col.actor", "col.action", "audit.details"] as Key[]).map((k) => <th key={k} scope="col" className={`${th} text-start`}>{t(k)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {view.entries.map((e) => (
                    <tr key={e.seq}>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>{clock(e.ts, lang)}</td>
                      <td className={td}><bdi>{auditWho(e.actor, t)}</bdi></td>
                      <td className={td}>{auditWhat(e.action, t)}</td>
                      <td className={`${td} text-xs text-stone`}>
                        <details>
                          <summary className="cursor-pointer select-none hover:text-ink">{t("audit.details")}</summary>
                          <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                            <dt>{t("col.seq")}</dt><dd className="tabular-nums">{e.seq}</dd>
                            <dt>{t("col.actor")}</dt><dd className="font-mono break-all"><bdi dir="ltr">{e.actor}</bdi></dd>
                            <dt>{t("audit.code")}</dt><dd className="font-mono break-all"><bdi dir="ltr">{e.action}</bdi></dd>
                            {e.target !== undefined && <><dt>{t("audit.target")}</dt><dd className="font-mono break-all"><bdi dir="ltr">{e.target}</bdi></dd></>}
                          </dl>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
