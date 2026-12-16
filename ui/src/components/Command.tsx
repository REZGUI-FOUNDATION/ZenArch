// The command screen. Seat: layout A. Operations room: layout A, then the full sessions view and
// the quota in detail. Headquarters: every section as a panel to drag, reorder and keep.
import { UsageLine } from "./UsageLine.tsx";
import { useCallback, useMemo, useState, useEffect } from "react";
import { useActivity } from "../hooks/useActivity.ts";
import { useCatalog } from "../hooks/useCatalog.ts";
import { useChat } from "../hooks/useChat.ts";
import { useLocalChat } from "../hooks/useLocalChat.ts";
import { useThreads } from "../hooks/useThreads.ts";
import { sessionName } from "../lib/newchat.ts";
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
import type { Live } from "../hooks/useLive.ts";
import { AssistantDrawer } from "./AssistantDrawer.tsx";
import { CommandMap } from "./CommandMap.tsx";
import { Activity } from "./Activity.tsx";
import { Agents } from "./Agents.tsx";
import { Board } from "./Board.tsx";
import { ChatTools } from "./ChatTools.tsx";
import { CommandBar } from "./CommandBar.tsx";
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

interface Props { s: Sitrep; live: Live; now: number; t: T; lang: Lang; level: Level; voice: boolean; voiceOn: boolean; onVoiceOn: () => void; assistant: Assistant | undefined; onAssistant: (a: Assistant) => void; pins: Pins; noticeSeen: boolean; onNoticeSeen: () => void; /** A session to select at once (just started from the first screen). */ initialSession?: string | undefined; /** False on a paired phone: its listener has no chat routes (P6-005). */ canChat?: boolean }

export function Command({ s, live, now, t, lang, level, voice, voiceOn, onVoiceOn, assistant, onAssistant, pins, noticeSeen, onNoticeSeen, initialSession, canChat = true }: Props) {
  const rows = pinFirst(toRows(s), pins.pinned, (r) => r.session);
  const [picked, setPicked] = useState<string | undefined>(initialSession);
  const row = rows.find((r) => r.session !== undefined && r.session === picked);
  // A live session can be selected before the situation report lists it (a session just started).
  const selected = picked;
  // With no chat there is nothing to read again on each report: those reads would only use up a phone's limit.
  const signal = canChat ? s.to : "";
  const chat = useChat(selected, signal);
  const threads = useThreads();
  const local = useLocalChat(threads.thread);
  // Keep the Chats list current: on load, on a thread switch and after each message.
  useEffect(threads.refresh, [threads.refresh, threads.thread, local.messages.length]);
  const names = useMemo(() => new Map(rows.flatMap((r) => (r.session !== undefined ? [[r.session, r.name] as const] : []))), [rows]);
  const name = row?.name ?? (selected !== undefined ? sessionName(selected, names, chat.cwd) ?? t("chat.newSession") : undefined);
  const pick = { live: chat.live, ...(selected !== undefined ? { selected } : {}), onSelect: setPicked };
  const target = assistant === "local" ? "local" : "claude";
  // "New chat" from the + menu: ChatTools owns the dialog, so it watches this counter.
  const [newChat, setNewChat] = useState(0);
  const tools = <ChatTools newChat={newChat} t={t} target={target} localEnabled={local.enabled} onAssistant={onAssistant} session={selected} live={chat.live} names={names}
    onSession={setPicked} threads={threads} noticeSeen={noticeSeen} onNoticeSeen={onNoticeSeen} cwd={target === "local" ? null : chat.cwd} />;
  const bar = !canChat ? <p className="border-t border-hairline py-4 text-sm text-stone">{t("places.noChat")}</p> : <CommandBar t={t} lang={lang} chat={chat} local={local} voice={voice} voiceOn={voiceOn} onVoiceOn={onVoiceOn} onNewChat={() => setNewChat((n) => n + 1)} onSession={setPicked} target={target} tools={tools} usage={<UsageLine t={t} lang={lang} quota={s.quota} line={chat.line} now={now} />} thread={threads.thread} onAssistant={onAssistant}
    {...(selected !== undefined ? { session: selected } : {})} {...(name !== undefined ? { name } : {})} />;
  const top = <StatTiles counts={tally(rows)} needs={waitingCount(s, live.decisions)} oldest={oldestWait(s.needsYou.map((x) => x.waitingMs))} quota={s.quota} t={t} lang={lang} />;
  const welcome = canChat && isFirstRun(s) && <Welcome t={t} assistant={assistant} onPick={onAssistant} />;
  const [brief, setBrief] = useState(false);
  const closeBrief = useCallback(() => setBrief(false), []);
  const feed = useActivity(signal);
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
  const needs = <NeedsYou asks={pinFirst(toAsks(s), pins.pinned, (a) => a.item?.session)} t={t} lang={lang} live={live} now={now} pins={pins} />;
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
