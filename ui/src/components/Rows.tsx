// The deck of rows under the top line: one per live session or agent, readable with 30 of them.
import { useState } from "react";
import type { Key } from "../lib/i18n.ts";
import { blockerText } from "../lib/server-text.ts";
import type { Kind, Row } from "../lib/rows.ts";
import { fold } from "../lib/rows.ts";
import type { Pins } from "../lib/pins.ts";
import { SessionTools } from "./SessionTools.tsx";
import { Shape, Status } from "./Status.tsx";

const WORD: Record<Kind, Key> = { needs: "state.needs", stuck: "state.stuck", working: "state.working", idle: "state.idle" };
// Status chips: shape, word and a light wash of the status colour (whole class names for Tailwind).
const CHIP: Record<Kind, string> = { needs: "bg-torii/10 text-torii", working: "bg-moss/10 text-moss", stuck: "bg-ochre/10 text-ochre", idle: "bg-stone/10 text-stone" };

interface Pick { live: ReadonlySet<string>; selected?: string; onSelect: (session: string | undefined) => void }

function RowLine({ row, t, pick, pins }: { row: Row; t: (k: Key, v?: Record<string, string | number>) => string; pick: Pick; pins: Pins }) {
  const id = row.session;
  const chosen = id !== undefined && pick.selected === id;
  return (
    <li className={`flex min-w-0 items-center gap-3 overflow-hidden border-b border-hairline px-1 py-2 text-sm ${chosen ? "bg-stone/10" : ""}`}>
      <span className={`w-28 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${CHIP[row.kind]}`}>
        <Status kind={row.kind} word={row.paused ? `${t(WORD[row.kind])}, ${t("state.paused")}` : t(WORD[row.kind])} />
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        {id === undefined ? <bdi className="shrink-0 font-semibold">{row.name}</bdi> : (
          <button type="button" aria-pressed={chosen} onClick={() => pick.onSelect(chosen ? undefined : id)} className="max-w-[60%] shrink-0 truncate rounded-sm text-start font-semibold hover:underline">
            <bdi>{row.name}</bdi>
          </button>
        )}
        {id !== undefined && pick.live.has(id) && <span className="shrink-0 rounded-full border border-hairline px-2 text-xs text-moss">{t("rows.chatLive")}</span>}
        {row.where !== undefined && <bdi className="min-w-0 truncate text-stone">{row.where}</bdi>}
        {row.blocker !== undefined && <bdi className="min-w-0 truncate text-stone">{blockerText(row.blocker, t)}</bdi>}
        {row.note !== undefined && <bdi className="min-w-0 truncate text-stone">{row.note}</bdi>}
      </span>
      {id !== undefined && <SessionTools session={id} pins={pins} t={t} />}
      {row.id !== undefined && <bdi className="hidden font-mono text-xs text-stone sm:inline">{row.id}</bdi>}
    </li>
  );
}

export function Rows({ rows, t, pick, pins }: { rows: Row[]; t: (k: Key, v?: Record<string, string | number>) => string; pick: Pick; pins: Pins }) {
  const [open, setOpen] = useState(false);
  // A session you can chat with is never folded away: it stays in the shown rows.
  const chat = (r: Row): boolean => r.session !== undefined && pick.live.has(r.session);
  const folded = fold(rows);
  const shown = [...folded.shown, ...folded.idle.filter(chat)];
  const idle = folded.idle.filter((r) => !chat(r));
  if (rows.length === 0) return <p className="py-3 text-sm text-stone">{t("rows.empty")}</p>;
  return (
    <div className="@container">
      <ul className="grid grid-cols-1 gap-x-8 @2xl:grid-cols-2 @6xl:grid-cols-3">
        {(open ? [...shown, ...idle] : shown).map((row) => <RowLine key={row.key} row={row} t={t} pick={pick} pins={pins} />)}
      </ul>
      {idle.length > 0 && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          className="mt-2 inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm text-stone hover:text-ink">
          <Shape kind="idle" />
          {open ? t("rows.fold") : t("rows.idleMore", { n: idle.length })}
        </button>
      )}
    </div>
  );
}
