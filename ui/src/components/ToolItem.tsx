// One tool found on this computer (P6-145): its name and role, a dot and a word for its state, what was seen and how,
// and the buttons. The tool names come from the server's data. A tool with no adapter says "Found, not supported yet"
// and links the tool's own page; it never pretends. A tool that shows its plan first (Claude Code) opens its own card.
import { useState } from "react";
import type { Key, T } from "../lib/i18n.ts";
import type { ToolRow } from "../lib/tools.ts";
import { connectTool, hideTool } from "../lib/tools.ts";
import { ConnectClaude } from "./ConnectClaude.tsx";
import { MarkDrawing } from "./WaitingMark.tsx";
import { Shape } from "./Status.tsx";

const ROLE_KEYS: Readonly<Record<string, Key>> = { "interactive agent session": "tools.role.session", "agent company": "tools.role.company", "agent gateway": "tools.role.gateway" };
/** The role in the reader's language; a role the table does not know stays as the server sent it. */
const roleWord = (role: string, t: T): string => { const k = ROLE_KEYS[role]; return k === undefined ? role : t(k); };

/** The tool whose connection is a plan the person reads first. An id, not a name. */
export const PLAN_FIRST = "claude-code";
const CODES = new Set(["start", "adapter", "refused", "slow", "redirect", "too-large", "bad-answer"]);
const btn = "min-h-9 rounded-md border border-strong px-3 text-sm transition-transform duration-150 ease-out hover:border-ink active:scale-[0.97] focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

/** The dot and the word of a row. Pure to read: the colour never comes alone. */
export function StateMark({ r, t }: { r: ToolRow; t: T }) {
  if (r.connected) return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Shape kind="done" /><span>{t("tools.state.connected")}</span></span>;
  if (!r.supported) return <span className="inline-flex items-center gap-1.5"><Shape kind="idle" /><span>{t("tools.unsupported")}</span></span>;
  const kind = r.state === "ready" ? "working" : r.state === "absent" ? "idle" : "stuck";
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Shape kind={kind} /><span>{t(`tools.state.${r.state}` as Key)}</span></span>;
}

function Seen({ r, t }: { r: ToolRow; t: T }) {
  const via = r.via.map((v) => t(`tools.via.${v}` as Key)).join(", ");
  const d = r.detail;
  const first = [t(`tools.found.${r.found}` as Key), via === "" ? "" : t("tools.via", { via })].filter((x) => x !== "").join(". ");
  return (
    <p className="mt-1 text-xs text-stone">
      {first}.
      {d?.companies !== undefined && d.count !== undefined && <> {t("tools.companies", { n: d.count })} <bdi>{d.companies.join(", ")}</bdi>.</>}
      {d?.companies === undefined && d?.count !== undefined && <> {t("tools.sessions", { n: d.count })}.</>}
    </p>
  );
}

/** A refusal in plain words, with its code on its own line. */
export function Fail({ f, t }: { f: { error: string; code?: string }; t: T }) {
  return <p role="alert" className="mt-2 text-sm"><bdi dir="auto">{t("tools.failed", { error: f.error })}</bdi>{f.code !== undefined && <span className="mt-0.5 block text-xs text-stone">{t("tools.code", { code: f.code })}</span>}</p>;
}

export function ToolItem({ r, t, onChange, busyAll = false }: { r: ToolRow; t: T; onChange: (row: ToolRow) => void; busyAll?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState(false);
  const [fail, setFail] = useState<{ error: string; code?: string }>();
  const connect = async (): Promise<void> => {
    if (r.id === PLAN_FIRST) { setPlan((p) => !p); return; }
    setBusy(true);
    setFail(undefined);
    const a = await connectTool(r.id);
    setBusy(false);
    if ("row" in a) onChange(a.row);
    else setFail(a);
  };
  const hide = async (): Promise<void> => {
    if (await hideTool(r.id, !r.hidden)) onChange({ ...r, hidden: !r.hidden });
  };
  const can = r.supported && r.state === "ready" && !r.connected;
  const why = r.code !== undefined && CODES.has(r.code) ? t(`tools.needs.${r.code}` as Key) : (r.needs ?? "");
  return (
    <li className="border-b border-hairline py-3 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0"><bdi className="font-semibold">{r.name}</bdi> <span className="text-xs text-stone">{roleWord(r.role, t)}</span></p>
        <span className="text-sm"><StateMark r={r} t={t} /></span>
      </div>
      <Seen r={r} t={t} />
      {r.address !== undefined && <code dir="ltr" className="mt-0.5 inline-block text-xs text-stone">{r.address}</code>}
      {why !== "" && !r.connected && <p className="mt-1 text-sm">{why}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {can && (
          <button type="button" className={btn} disabled={busy || busyAll} aria-busy={busy} onClick={() => void connect()}>
            {busy ? <span className="inline-flex items-center gap-1.5"><MarkDrawing size={16} /><span>{t("tools.connecting")}</span></span> : t("tools.connect")}
          </button>
        )}
        {can && r.id === PLAN_FIRST && <span className="text-xs text-stone">{t("tools.claudeFirst")}</span>}
        {!r.supported && /^https:\/\//.test(r.url) && <a className="text-sm underline hover:text-torii" href={r.url} target="_blank" rel="noopener noreferrer">{t("tools.page")}</a>}
        {!r.connected && <button type="button" className={`${btn} ms-auto text-stone`} onClick={() => void hide()}>{t(r.hidden ? "tools.unhide" : "tools.hide")}</button>}
      </div>
      {fail !== undefined && <Fail f={fail} t={t} />}
      {plan && <div className="mt-3 rounded-lg border border-hairline p-3"><ConnectClaude t={t} /></div>}
    </li>
  );
}
