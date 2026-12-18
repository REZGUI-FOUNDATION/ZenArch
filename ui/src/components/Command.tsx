// The command screen. Seat: layout A. Operations room: layout A, then the full sessions view and
// the quota in detail. Headquarters: every section as a panel to drag, reorder and keep.
import { useCallback, useMemo, useState } from "react";
import { useActivity } from "../hooks/useActivity.ts";
import { useCatalog } from "../hooks/useCatalog.ts";
import type { Sitrep } from "../lib/api.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { lastContact } from "../lib/contact.ts";
import { autoRunning } from "../lib/glow.ts";
import { directFrom } from "../lib/direct.ts";
import { toAsks, waitingCount } from "../lib/needs.ts";
import { pinFirst } from "../lib/pins.ts";
import type { Pins } from "../lib/pins.ts";
import type { Assistant, Level } from "../lib/prefs.ts";
import { toRows } from "../lib/rows.ts";
import { useRegister } from "../hooks/useRegister.ts";
import type { Live } from "../hooks/useLive.ts";
import { AssistantDrawer } from "./AssistantDrawer.tsx";
import { CommandMap } from "./CommandMap.tsx";
import { Activity } from "./Activity.tsx";
import { Agents } from "./Agents.tsx";
import { Board } from "./Board.tsx";
import { NeedsYou } from "./NeedsYou.tsx";
import { Quota } from "./Quota.tsx";
import { Report } from "./Report.tsx";
import { Rows } from "./Rows.tsx";
import { Security } from "./Security.tsx";
import { Sessions } from "./Sessions.tsx";
import { oldestWait, tally } from "../lib/tiles.ts";
import { Welcome } from "./Welcome.tsx";
import { isFirstRun } from "../lib/welcome.ts";
import { StatTiles } from "./StatTiles.tsx";
import { useAgentsRepo } from "../hooks/useAgentsRepo.ts";

interface Props { s: Sitrep; live: Live; now: number; t: T; lang: Lang; level: Level; assistant: Assistant | undefined; onAssistant: (a: Assistant) => void; pins: Pins; /** The sessions with a live chat, for the lists (the chat itself lives above the tabs, P6-135). */ chatLive: ReadonlySet<string>; /** The selected session and how to select one. */ picked: string | undefined; onPick: (id: string | undefined) => void; /** False on a paired phone: its listener has no chat routes (P6-005). */ canChat?: boolean }

export function Command({ s, live, now, t, lang, level, pins, chatLive, picked, onPick, canChat = true }: Props) {
  const register = useRegister(s.to);
  const { repos } = useAgentsRepo();
  const rows = pinFirst(toRows(s, register), pins.pinned, (r) => r.session);
  // A live session can be selected before the situation report lists it (a session just started).
  const selected = picked;
  const pick = { live: chatLive, ...(selected !== undefined ? { selected } : {}), onSelect: onPick };
  // The chat is above every tab (ChatDock): this page only says when there is none.
  const bar = !canChat ? <p className="border-t border-hairline py-4 text-sm text-stone">{t("places.noChat")}</p> : null;
  const top = <StatTiles counts={tally(rows)} needs={waitingCount(s, live.decisions, repos)} oldest={oldestWait(s.needsYou.map((x) => x.waitingMs))} quota={s.quota} t={t} lang={lang} />;
  const welcome = canChat && isFirstRun(s) && <Welcome t={t} />;
  const [brief, setBrief] = useState(false);
  const closeBrief = useCallback(() => setBrief(false), []);
  const feed = useActivity(canChat ? s.to : "");
  const catalog = useCatalog();
  const contact = useMemo(() => lastContact(s, Array.isArray(feed) ? feed : undefined), [s, feed]);
  const direct = useMemo(() => directFrom(s), [s]);
  const map = <CommandMap rows={rows} catalog={catalog} contact={contact} direct={direct} quota={s.quota} autorun={autoRunning(s.autoRuns, now)} now={now} t={t} lang={lang} onAssistant={() => setBrief(true)} />;
  const drawer = brief && <AssistantDrawer s={s} rows={rows} t={t} lang={lang} onClose={closeBrief} />;
  const rowsPanel = (
    <section aria-labelledby="rows-title" className="rounded-xl border border-hairline bg-raised">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-4 py-3">
        <h2 id="rows-title" className="font-semibold">{t("rows.title")}</h2>
        <p className="text-xs text-stone">{t("rows.order")}</p>
      </header>
      <div className="px-4 py-2"><Rows rows={rows} t={t} pick={pick} pins={pins} /></div>
    </section>
  );
  const needs = <NeedsYou asks={pinFirst(toAsks(s, repos), pins.pinned, (a) => a.item?.session)} t={t} lang={lang} live={live} now={now} pins={pins} />;
  if (level === "hq") {
    return (
      <>
        {welcome}
        {top}
        {drawer}
        <Board t={t} panels={{
          map,
          activity: <Activity items={feed} t={t} lang={lang} />,
          rows: <div className="py-3"><Rows rows={rows} t={t} pick={pick} pins={pins} /></div>,
          report: <div className="py-4"><Report s={s} t={t} lang={lang} /></div>,
          needs: <div className="py-4">{needs}</div>,
          sessions: <Sessions s={s} t={t} lang={lang} pins={pins} pc={canChat} />,
          agents: <Agents s={s} t={t} lang={lang} live={live} pc={canChat} />,
          quota: <Quota quota={s.quota} t={t} lang={lang} now={now} />,
          security: <Security t={t} lang={lang} version={s.to} />,
        }} />
        {bar}
      </>
    );
  }
  return (
    <>
      {welcome}
      {top}
      {drawer}
      <div className="grid grid-cols-1 gap-4 py-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">{map}{rowsPanel}</div>
        <aside className="order-first flex flex-col gap-4 lg:order-none">{needs}<Activity items={feed} t={t} lang={lang} /></aside>
      </div>
      <div className="border-t border-hairline py-6"><Report s={s} t={t} lang={lang} /></div>
      {level === "ops" && (
        <div className="border-t border-hairline">
          <Sessions s={s} t={t} lang={lang} pins={pins} pc={canChat} />
          <Quota quota={s.quota} t={t} lang={lang} now={now} />
        </div>
      )}
      {bar}
    </>
  );
}
