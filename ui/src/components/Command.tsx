// The command screen. Seat: layout A. Operations room: layout A, then the full sessions view and
// the quota in detail. Headquarters: every section as a panel to drag, reorder and keep.
import type { Sitrep } from "../lib/api.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { toAsks, waitingCount } from "../lib/needs.ts";
import type { Level } from "../lib/prefs.ts";
import { toRows } from "../lib/rows.ts";
import type { LiveState } from "../lib/stream.ts";
import { Agents } from "./Agents.tsx";
import { Board } from "./Board.tsx";
import { NeedsYou } from "./NeedsYou.tsx";
import { Quota } from "./Quota.tsx";
import { Report } from "./Report.tsx";
import { Rows } from "./Rows.tsx";
import { Security } from "./Security.tsx";
import { Sessions } from "./Sessions.tsx";
import { TopLine } from "./TopLine.tsx";

interface Props { s: Sitrep; live: LiveState; now: number; t: T; lang: Lang; level: Level }

export function Command({ s, live, now, t, lang, level }: Props) {
  const rows = toRows(s);
  const sessions = rows.filter((r) => r.key.startsWith("s:")).length;
  const top = <TopLine quota={s.quota} waiting={waitingCount(s)} sessions={sessions} agents={rows.length - sessions} updated={s.to} t={t} lang={lang} />;
  const needs = <NeedsYou asks={toAsks(s)} t={t} lang={lang} live={live} now={now} />;
  if (level === "hq") {
    return (
      <>
        {top}
        <Board t={t} panels={{
          rows: <div className="py-3"><Rows rows={rows} t={t} /></div>,
          report: <div className="py-4"><Report s={s} t={t} lang={lang} /></div>,
          needs: <div className="py-4">{needs}</div>,
          sessions: <Sessions s={s} t={t} lang={lang} />,
          agents: <Agents s={s} t={t} lang={lang} />,
          quota: <Quota quota={s.quota} t={t} lang={lang} now={now} />,
          security: <Security t={t} lang={lang} version={s.to} />,
        }} />
      </>
    );
  }
  return (
    <>
      {top}
      <div className="py-4"><Rows rows={rows} t={t} /></div>
      <div className="grid grid-cols-1 gap-8 border-t border-hairline py-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Report s={s} t={t} lang={lang} />
        <aside>{needs}</aside>
      </div>
      {level === "ops" && (
        <div className="border-t border-hairline">
          <Sessions s={s} t={t} lang={lang} />
          <Quota quota={s.quota} t={t} lang={lang} now={now} />
        </div>
      )}
    </>
  );
}
