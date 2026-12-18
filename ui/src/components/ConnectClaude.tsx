// Settings card "Connect Claude Code" (P1-104, design docs/design/P1-064-connect-claude-code.md): the plan in plain
// words, then Connect; Undo while the server says it is possible. "Connected" is shown only when the server said so.
// The administrator step of the old channel plugin stays a command to copy, behind "Advanced".
import { useCallback, useEffect, useState } from "react";
import { fetchPlan, groupChanges, postConnect } from "../lib/connect-claude.ts";
import type { Done, Plan } from "../lib/connect-claude.ts";
import type { Key, T } from "../lib/i18n.ts";
import { CopyLine } from "./CopyLine.tsx";
import { Reading } from "./WaitingMark.tsx";

const btn = "min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

export function ConnectClaude({ t }: { t: T }) {
  const [plan, setPlan] = useState<Plan>();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<"connect" | "undo">();
  const [note, setNote] = useState<{ bad: boolean; key: Key; vars?: Record<string, string> }>();
  const load = useCallback(async () => {
    setPlan(await fetchPlan());
    setLoaded(true);
  }, []);
  useEffect(() => {
    let alive = true;
    void fetchPlan().then((p) => { if (alive) { setPlan(p); setLoaded(true); } });
    return () => { alive = false; };
  }, []);
  const run = async (kind: "connect" | "undo", id: string): Promise<void> => {
    setBusy(kind);
    setNote(undefined);
    const r: Done = await postConnect(kind === "connect" ? "/api/connect-claude" : "/api/connect-claude/undo", id);
    setBusy(undefined);
    if (r.ok) {
      setNote(kind === "undo" ? { bad: false, key: "connect.undone" } : r.backup === undefined ? { bad: false, key: "connect.doneNoBackup" } : { bad: false, key: "connect.done", vars: { backup: r.backup } });
      await load();
      return;
    }
    const why = r.why === "" ? t("connect.offline") : r.why;
    setNote(kind === "undo" ? { bad: true, key: "connect.undoChanged", vars: { why } } : r.plan?.state === "plan" ? { bad: true, key: "connect.changed" } : { bad: true, key: "connect.failed", vars: { why } });
    await load();
  };
  return (
    <section aria-labelledby="connect-title" className="border-b border-hairline py-5">
      <h2 id="connect-title" className="font-semibold">{t("connect.title")}</h2>
      <p className="mt-2 text-sm text-stone">{t("connect.intro")}</p>
      {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`mt-2 text-sm ${note.bad ? "text-torii" : ""}`}>{t(note.key, note.vars)}</p>}
      {!loaded ? <Reading t={t} label={t("connect.loading")} className="mt-2" /> : plan === undefined ? (
        <p role="alert" className="mt-2 text-sm text-torii">{t("connect.unread")}</p>
      ) : plan.state === "unreadable" ? (
        <p role="alert" className="mt-2 text-sm text-torii">{t("connect.unreadable", { why: plan.reason })}</p>
      ) : plan.state === "connected" ? (
        <div className="mt-2">
          <p className="text-sm font-semibold"><span aria-hidden>{"\u2713 "}</span>{t("connect.connected")}</p>
          {plan.undo.available && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className={btn} disabled={busy !== undefined} onClick={() => plan.undo.available && void run("undo", plan.undo.id)}>{busy === "undo" ? t("connect.undoing") : t("connect.undo")}</button>
              <span className="text-xs text-stone">{t("connect.undoHint")}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2">
          <h3 className="text-sm font-semibold">{t("connect.changes")}</h3>
          <ul className="mt-1 list-disc ps-5 text-sm">
            {groupChanges(plan.changes).map((g) => <li key={g.key}>{t(`connect.sum.${g.key}`, { n: g.n })}</li>)}
          </ul>
          <details className="mt-2 text-xs text-stone">
            <summary className="cursor-pointer py-1">{t("connect.exact")}</summary>
            <ul dir="ltr" className="mt-1 list-disc ps-5 text-start font-mono">{plan.changes.map((c) => <li key={c}>{c}</li>)}</ul>
          </details>
          <p className="mt-2 text-xs text-stone">{t("connect.file")}: <bdi dir="ltr" className="break-all font-mono">{plan.file}</bdi></p>
          <div className="mt-3">
            <button type="button" className={`${btn} bg-ink text-paper`} disabled={busy !== undefined} onClick={() => void run("connect", plan.planId)}>{busy === "connect" ? t("connect.connecting") : t("connect.connect")}</button>
          </div>
        </div>
      )}
      {/* The channel plugin is an old path (audit 18/12/2026 item 2.7): the chat runs Claude Code headless, so the command
          stays behind "Advanced" instead of asking a user to open a terminal. */}
      <details className="mt-3 text-xs text-stone">
        <summary className="min-h-10 cursor-pointer py-2">{t("connect.advanced")}</summary>
        <p className="mt-1">{t("connect.advanced.why")}</p>
        <p className="mt-2">{t("connect.channel")}</p>
        <CopyLine cmd="zenarch channel --yes" t={t} />
      </details>
    </section>
  );
}
