// File locks per session (P3-049), under the Sessions table. A session takes a lock when it edits a file
// (the lock hook, docs/locks.md); the human may release one here. The release asks first, then goes to the
// server, which audits it. File and folder names are shown escaped.
import { useCallback, useEffect, useState } from "react";
import type { SitrepSession } from "../lib/api.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { byHolder, fetchLocks, releaseLock } from "../lib/locks.ts";
import type { LockRow } from "../lib/locks.ts";

export function SessionLocks({ t, lang, sessions, version }: { t: T; lang: Lang; sessions: SitrepSession[]; version: string }) {
  const [locks, setLocks] = useState<LockRow[]>();
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => void fetchLocks().then((v) => { if (v !== undefined) setLocks(v); }), []);
  useEffect(load, [load, version]);
  const release = async (l: LockRow): Promise<void> => {
    if (!window.confirm(t("locks.confirm", { file: l.file }))) return;
    setFailed(!(await releaseLock(l.id)));
    load();
  };
  const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" });
  const project = (holder: string): string | undefined => sessions.find((x) => x.session === holder)?.project;
  return (
    <section aria-labelledby="locks-title" className="mt-8">
      <h2 id="locks-title" className="text-lg font-semibold">{t("locks.title")}</h2>
      <p className="mt-1 text-sm text-stone">{t("locks.hint")}</p>
      {failed && <p role="alert" className="mt-2 text-sm text-torii">{t("locks.failed")}</p>}
      {locks !== undefined && locks.length === 0 && <p className="mt-3 text-sm text-stone">{t("locks.none")}</p>}
      {byHolder(locks ?? []).map(([holder, list]) => (
        <div key={holder} className="mt-3 rounded-lg border border-hairline p-3">
          <h3 className="text-sm font-semibold"><bdi>{project(holder) ?? t("notRecorded")}</bdi> <span className="font-mono text-xs font-normal text-stone"><bdi>{holder.slice(0, 8)}</bdi></span></h3>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {list.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <bdi className="font-mono text-xs">{l.folder === "" ? l.file : `${l.folder}/${l.file}`}</bdi>
                <span className="text-xs text-stone">{t("locks.until", { time: time.format(new Date(l.until)) })}</span>
                <button type="button" onClick={() => void release(l)} className="ms-auto rounded border border-strong px-2 py-0.5 text-xs">{t("locks.release")}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
