// Connected tools (P5-016): bridged tools with their last report, add (token shown once) and revoke.
// Both writes ask "Yes / No" first and send confirm: true only after Yes; the server checks it again.
// Tools that ask to pair (P5-049, board Q7) show with their name and six-digit code; Confirm sends that
// code, Refuse drops the request. The list is read again every 5 s while this screen is open.
import { useEffect, useState } from "react";
import { Reading } from "./WaitingMark.tsx";
import { useRetry } from "../hooks/useRetry.ts";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { CopyLine } from "./CopyLine.tsx";
import { ConnState, RetryButton } from "./LinkState.tsx";
import { th, td } from "./Sessions.tsx";
import { Status } from "./Status.tsx";
import { ToolsPlus } from "./ToolsPlus.tsx";

interface Row { id: string; name: string; kind: string; revoked?: string; state?: string; message?: string; lastEvent?: string; quiet: boolean }
interface Pending { id: string; name: string; kind: string; code: string }
interface View { kinds: string[]; connections: Row[]; pending?: Pending[] }
type Ask = { add: true } | { revoke: Row };

const STATE: Record<string, "working" | "idle" | "stuck" | "needs"> = { working: "working", idle: "idle", stuck: "stuck", "needs-you": "needs" };
const btn = "rounded-md border border-hairline px-3 py-1 text-sm hover:bg-raised";

async function send(path: string, body: unknown): Promise<Record<string, unknown>> {
  const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(typeof j["error"] === "string" ? j["error"] : String(r.status));
  return j;
}

const load = (): Promise<View | undefined> => fetch("/api/connections", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<View>) : undefined), () => undefined);

/** A tool that reported before and is quiet now: the same word and Retry as every connection (P6-109). It can only look again. */
function Quiet({ r, onView, t, lang }: { r: Row; onView: (v: View) => void; t: T; lang: Lang }) {
  const [asked, retry] = useRetry(async () => { const v = await load(); if (v !== undefined) onView(v); });
  return (
    <span className="flex flex-wrap items-center gap-2">
      <ConnState phase="lost" {...(r.lastEvent === undefined ? {} : { more: t("conn.lost", { time: clock(r.lastEvent, lang) }) })} t={t} />
      <RetryButton asked={asked} onRetry={retry} about={r.name} t={t} />
    </span>
  );
}

export function Connections({ t, lang, version }: { t: T; lang: Lang; version: string }) {
  const [view, setView] = useState<View>();
  const [name, setName] = useState("");
  const [kind, setKind] = useState("tool");
  const [ask, setAsk] = useState<Ask>();
  const [token, setToken] = useState<string>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    void load().then((v) => { if (alive && v !== undefined) setView(v); });
    return () => { alive = false; };
  }, [version, tick]);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 5000);
    return () => clearInterval(timer);
  }, []);
  const pair = async (p: Pending, confirm: boolean): Promise<void> => {
    setError(undefined);
    try {
      await send("/api/connections/pair", confirm ? { id: p.id, code: p.code, confirm: true } : { id: p.id, refuse: true });
    } catch (e) {
      setError((e as Error).message);
    }
    setTick((n) => n + 1);
  };
  const yes = async (): Promise<void> => {
    if (ask === undefined) return;
    setError(undefined);
    try {
      if ("add" in ask) {
        const j = await send("/api/connections", { name: name.trim(), kind, confirm: true });
        setToken(typeof j["token"] === "string" ? j["token"] : undefined);
        setName("");
      } else await send("/api/connections/revoke", { id: ask.revoke.id, confirm: true });
    } catch (e) {
      setError((e as Error).message);
    }
    setAsk(undefined);
    setTick((n) => n + 1);
  };
  const rows = view?.connections ?? [];
  return (
    <section aria-labelledby="conn-title" className="mt-10">
      <div className="flex items-center justify-between gap-3">
        <h2 id="conn-title" className="text-lg font-semibold">{t("conn.title")}</h2>
        <ToolsPlus t={t} />
      </div>
      {(view?.pending ?? []).length > 0 && (
        <div className="mt-2 rounded-lg border border-hairline p-3" role="region" aria-label={t("conn.pending")}>
          <p className="text-sm font-medium">{t("conn.pending")}</p>
          <p className="text-sm text-stone">{t("conn.pendingHelp")}</p>
          <ul className="mt-2 space-y-2">
            {(view?.pending ?? []).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 text-sm">
                <bdi className="font-medium">{p.name}</bdi> <span className="text-stone">{p.kind}</span>
                <span>{t("conn.code")}: <code dir="ltr" className="font-mono text-base tracking-widest">{p.code}</code></span>
                <button type="button" className={btn} onClick={() => void pair(p, true)}>{t("conn.confirm")}</button>
                <button type="button" className={btn} onClick={() => void pair(p, false)}>{t("conn.refuse")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {view === undefined ? <Reading t={t} label={t("wait.read")} className="mt-2" /> : rows.length === 0 ? <p className="mt-2 text-sm text-stone">{t("conn.none")}</p> : (
        <div className="relative mt-2 overflow-x-auto rounded-lg border border-hairline">
          <table className="w-full text-sm">
            <thead className="border-b border-hairline bg-raised">
              <tr>{(["conn.name", "conn.kind", "conn.state"] as const).map((k) => <th key={k} scope="col" className={`${th} text-start`}>{t(k)}</th>)}<th scope="col" className={th} /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-hairline last:border-0">
                  <td className={td}><bdi>{r.name}</bdi></td>
                  <td className={td}>{r.kind}</td>
                  <td className={`${td} [&>span]:whitespace-normal`}>
                    {r.revoked ? <span className="text-stone">{t("conn.revoked")}</span>
                      : r.state && r.quiet ? <Quiet r={r} onView={setView} t={t} lang={lang} />
                      : r.state ? <Status kind={STATE[r.state] ?? "idle"} word={`${r.state}${r.message ? `: ${r.message}` : ""}${r.lastEvent ? ` (${clock(r.lastEvent, lang)})` : ""}`} />
                      : <span className="text-stone">{t("conn.never")}</span>}
                  </td>
                  <td className={`${td} text-end`}>{!r.revoked && <button type="button" className={btn} onClick={() => setAsk({ revoke: r })}>{t("conn.revoke")}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.some((r) => r.state && r.quiet && !r.revoked) && <p className="mt-2 max-w-prose text-xs text-stone">{t("conn.lostHint")}</p>}
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() !== "") setAsk({ add: true }); }}>
        <label className="text-sm">{t("conn.name")} <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="ms-1 rounded-md border border-hairline bg-transparent px-2 py-1" /></label>
        <label className="text-sm">{t("conn.kind")} <select value={kind} onChange={(e) => setKind(e.target.value)} className="ms-1 rounded-md border border-hairline bg-transparent px-2 py-1">{(view?.kinds ?? ["tool"]).map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
        <button type="submit" className={btn} disabled={name.trim() === ""}>{t("conn.add")}</button>
      </form>
      {ask !== undefined && (
        <p role="alertdialog" aria-live="assertive" className="mt-3 text-sm">
          {"add" in ask ? t("conn.addConfirm", { name: name.trim() }) : t("conn.revokeConfirm", { name: ask.revoke.name })}{" "}
          <button type="button" className={btn} onClick={() => void yes()}>{t("conn.yes")}</button>{" "}
          <button type="button" className={btn} onClick={() => setAsk(undefined)}>{t("conn.no")}</button>
        </p>
      )}
      {token !== undefined && <div className="mt-3 text-sm"><p>{t("conn.token")}</p><CopyLine cmd={token} t={t} /></div>}
      {error !== undefined && <p className="mt-3 text-sm" role="alert">{t("conn.failed", { error })}</p>}
    </section>
  );
}
