// The command screen, layout A: top line, the rows, then the report and the Needs you column.
import type { Sitrep } from "../lib/api.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { toAsks, waitingCount } from "../lib/needs.ts";
import { toRows } from "../lib/rows.ts";
import type { LiveState } from "../lib/stream.ts";
import { NeedsYou } from "./NeedsYou.tsx";
import { Report } from "./Report.tsx";
import { Rows } from "./Rows.tsx";
import { TopLine } from "./TopLine.tsx";

export function Command({ s, live, now, t, lang }: { s: Sitrep; live: LiveState; now: number; t: T; lang: Lang }) {
  const rows = toRows(s);
  const sessions = rows.filter((r) => r.key.startsWith("s:")).length;
  return (
    <>
      <TopLine quota={s.quota} waiting={waitingCount(s)} sessions={sessions} agents={rows.length - sessions} updated={s.to} t={t} lang={lang} />
      <div className="py-4"><Rows rows={rows} t={t} /></div>
      <div className="grid grid-cols-1 gap-8 border-t border-hairline py-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Report s={s} t={t} lang={lang} />
        <aside><NeedsYou asks={toAsks(s)} t={t} lang={lang} live={live} now={now} /></aside>
      </div>
    </>
  );
}
