import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Agents } from "./components/Agents.tsx";
import { Connections } from "./components/Connections.tsx";
import { Health } from "./components/Health.tsx";
import { DailyReview } from "./components/DailyReview.tsx";
import { Captures } from "./components/Captures.tsx";
import { ConnectScreen } from "./components/ConnectScreen.tsx";
import { ChatDock } from "./components/ChatDock.tsx";
import { Command } from "./components/Command.tsx";
import { LinkCard, LinkSay } from "./components/LinkState.tsx";
import { JumpBox } from "./components/JumpBox.tsx";
import { InboxView } from "./components/InboxView.tsx";
import { NeedsTab } from "./components/NeedsTab.tsx";
import { PanelBoundary } from "./components/PanelBoundary.tsx";
import { ProblemNotice } from "./components/ProblemNotice.tsx";
import { PhoneMore } from "./components/PhoneMore.tsx";
import { PhoneBar, PhoneHeader } from "./components/PhoneShell.tsx";
import { Plans } from "./components/Plans.tsx";
import { Quota } from "./components/Quota.tsx";
import { Security } from "./components/Security.tsx";
import { Sessions } from "./components/Sessions.tsx";
import { ShortcutsHelp } from "./components/ShortcutsHelp.tsx";
import { Settings } from "./components/Settings.tsx";
import { Tasks } from "./components/Tasks.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { UpdateBanner } from "./components/UpdateBanner.tsx";
import { WaitingMark } from "./components/WaitingMark.tsx";
import { useAlerts } from "./hooks/useAlerts.ts";
import { useArrived } from "./hooks/useArrived.ts";
import { ControlContext } from "./hooks/useControl.ts";
import { useLive } from "./hooks/useLive.ts";
import type { Live } from "./hooks/useLive.ts";
import { useNow } from "./hooks/useNow.ts";
import { useQuiet } from "./hooks/useQuiet.ts";
import { isQuietAt } from "./lib/quiet.ts";
import { alertBody } from "./lib/why-now.ts";
import { useAssistantSync } from "./hooks/useAssistantSync.ts";
import { useChatSide } from "./hooks/useChatSide.ts";
import { usePhone } from "./hooks/usePhone.ts";
import { usePrefs } from "./hooks/usePrefs.ts";
import { useTab } from "./hooks/useTab.ts";
import { useUpdate } from "./hooks/useUpdate.ts";
import { useAgentsRepo } from "./hooks/useAgentsRepo.ts";
import { groupsOf } from "./lib/arrived.ts";
import { ASSISTANT_SAVED } from "./lib/assistant.ts";
import { CONNECT_OPEN } from "./lib/connect-call.ts";
import type { Arrived } from "./lib/connect-steps.ts";
import { browserLang, dirOf, translate } from "./lib/i18n.ts";
import type { Key, T } from "./lib/i18n.ts";
import { toAsks, waitingCount } from "./lib/needs.ts";
import { pageTitle } from "./lib/inbox.ts";
import { splitMuted, toggleId } from "./lib/pins.ts";
import type { Pins } from "./lib/pins.ts";
import { offeredTabs, withOpen } from "./lib/places.ts";
import { visibleTabs } from "./lib/prefs.ts";
import { cockpitOpen } from "./lib/connect-screen.ts";
import { toRows } from "./lib/rows.ts";
import { isHelpKey, isTypingTarget } from "./lib/welcome.ts";
import { speechSupported } from "./lib/voice.ts";
import type { SpeechHost } from "./lib/voice.ts";

/** The tabs that draw from the first situation report. */
const NEEDS_PICTURE: readonly string[] = ["command", "needs", "sessions", "agents", "quota", "security"];

export function App() {
  const live = useLive();
  return <ControlContext value={{ control: live.control, firstLoad: live.status === "connecting", onAnswer: live.answered }}><Cockpit live={live} /></ControlContext>;
}

function Cockpit({ live }: { live: Live }) {
  const now = useNow();
  const [prefs, setPrefs] = usePrefs();
  const assistant = useAssistantSync(prefs.assistant, (assistant) => setPrefs({ assistant }));
  // The phone layout (P6-005) shows Needs you first, with no assistant to choose before.
  const phone = usePhone();
  const chosen = prefs.assistant !== undefined;
  // A paired phone's listener offers no assistant: no chooser, no chat, and only the tabs it can read.
  const paired = !assistant.offered;
  // "Look around first, without a model" (P6-134) opens the cockpit with no assistant: the pill and Settings connect one later.
  const looking = prefs.connectSkipped === true;
  const open = cockpitOpen({ chosen, skipped: looking, phone, paired });
  const lang = prefs.lang ?? browserLang(navigator.languages);
  const t: T = (key, vars) => translate(lang, key, vars);
  const own = offeredTabs(visibleTabs(prefs.level, prefs.tabsOff), paired, phone);
  const screen = useTab(phone || paired ? own : withOpen(withOpen(own, "health"), "sessions"), phone);
  const tabs = screen === "health" || screen === "sessions" ? withOpen(own, screen) : own;
  // The places only a phone has are never reached on a wide screen.
  const tab = screen === "inbox" || screen === "more" || screen === "captures" ? "needs" : screen;
  // A new place starts at its top, not where the last one was left; a reload on a PC keeps its place.
  const shown = useRef(screen);
  useLayoutEffect(() => { if (phone || shown.current !== screen) scrollTo(0, 0); shown.current = screen; }, [phone, screen]);
  const [update, refreshUpdate] = useUpdate();
  const [jump, setJump] = useState(false);
  // The connect screen (P6-134): first until a model is chosen, and opened later from the top bar, Settings or the first-run card.
  const [connectOpen, setConnectOpen] = useState(false);
  useEffect(() => {
    const show = (): void => setConnectOpen(true);
    addEventListener(CONNECT_OPEN, show);
    return () => removeEventListener(CONNECT_OPEN, show);
  }, []);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setJump((v) => !v); }
      else if (isHelpKey(e) && !isTypingTarget(e.target as HTMLElement | null) && !document.querySelector("[aria-modal=true]")) { e.preventDefault(); setHelp(true); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);
  const s = live.sitrep;
  // The chat lives above the tabs (P6-135); a session just started from the first screen is selected in it.
  const side = useChatSide(s, !paired);
  const rows = s ? toRows(s) : [];
  const sessions = rows.filter((r) => r.key.startsWith("s:")).length;
  const { repos } = useAgentsRepo();
  const needs = s ? waitingCount(s, live.decisions, repos) : 0;
  const page = t(`tab.${screen}` as Key);
  const arrived = useArrived(s?.to ?? "", phone || (open && tab === "needs"));
  const unread = arrived.data ? groupsOf(arrived.data.items).unread.length : 0;
  useEffect(() => { document.title = pageTitle(needs, page); }, [needs, page]); // P2-042: the count in the browser tab
  // Opt-in notification and beep for a NEW Needs-you item (nothing leaves this machine).
  const [quiet, setQuiet] = useQuiet();
  const shownAsks = s ? splitMuted(toAsks(s), prefs.muted).shown : undefined;
  useAlerts(shownAsks?.map((a) => a.key), prefs, (n, fresh) => alertBody(n, shownAsks?.find((a) => a.key === fresh[fresh.length - 1]), t, lang),
    { now: isQuietAt(quiet, new Date(now)), passes: quiet.passes, digest: (n) => t("quiet.digest", { n }) });
  const pins: Pins = { muted: prefs.muted, pinned: prefs.pinned, onMute: (id) => setPrefs({ muted: toggleId(prefs.muted, id) }), onPin: (id) => setPrefs({ pinned: toggleId(prefs.pinned, id) }) };
  const showConnect = !paired && assistant.ready && (connectOpen || (prefs.assistant === undefined && prefs.connectSkipped !== true));
  const arrive = (a: Arrived): void => {
    side.threads.select(a.thread);
    setPrefs({ assistant: "local", chat: "side" });
    window.dispatchEvent(new Event(ASSISTANT_SAVED));
    setConnectOpen(false);
  };
  const dark = prefs.theme === "dark" || (prefs.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  if (showConnect) {
    return <ConnectScreen t={t} lang={lang} assistant={prefs.assistant} onArrived={arrive} onClaude={(thread) => { if (thread !== undefined) side.threads.select(thread); setPrefs({ assistant: "claude-channels", ...(thread !== undefined ? { chat: "side" as const } : {}) }); window.dispatchEvent(new Event(ASSISTANT_SAVED)); setConnectOpen(false); }}
      onLang={(l) => setPrefs({ lang: l })} onSkip={() => { setPrefs({ connectSkipped: true }); setConnectOpen(false); }} {...(prefs.assistant !== undefined || prefs.connectSkipped === true ? { onClose: () => setConnectOpen(false) } : {})} />;
  }
  return (
    <div className={`grid lg:grid-cols-[15rem_minmax(0,1fr)] ${phone ? "grid-cols-1 pb-(--bar)" : "min-h-dvh"}`}>
      <Sidebar tabs={tabs} tab={tab} counts={{ sessions, agents: rows.length - sessions }} needs={needs} t={t} />
      <div className="min-w-0">
        {live.status === "denied" && <p role="alert" className="border-b-2 border-torii bg-raised px-4 py-3 text-sm font-semibold sm:px-6">{t("link.denied")}</p>}
        <UpdateBanner info={update} t={t} />
        {phone ? <PhoneHeader screen={screen} link={live.link} needs={needs} projects={s?.sessions.map((x) => x.project) ?? []} onKept={() => void arrived.load()} t={t} /> : <TopBar tabs={tabs} tab={tab} level={prefs.level} onLevel={(level) => setPrefs({ level })} link={live.link} health={live.health}
          needs={needs} onJump={() => setJump(true)} dark={dark} onTheme={() => setPrefs({ theme: dark ? "light" : "dark" })} t={t} assistant={prefs.assistant} pill={!paired} watch={live.gateway} />}
        <LinkSay link={live.link} t={t} />
        <LinkCard link={live.link} seenAt={live.receivedAt} onRetry={live.retry} t={t} lang={lang} />
        {screen !== "settings" && <ProblemNotice problems={live.problems} t={t} lang={lang} onList={live.onProblems} />}
        {jump && <JumpBox tabs={tabs} rows={rows} t={t} onClose={() => setJump(false)} />}
        {help && <ShortcutsHelp t={t} onClose={() => setHelp(false)} />}
        <main className="mx-auto max-w-[1600px] px-4 pb-[calc(var(--bar)+6rem)] sm:px-6">
          {/* P6-146: the first picture has not come yet; the tabs that read it would be blank. */}
          {!s && live.status !== "denied" && NEEDS_PICTURE.includes(screen) && <WaitingMark block size={72} label={t("wait.app")} what={t("wait.app.slow")} late={t("wait.late")} className="min-h-[50vh]" />}
          {phone && screen === "more" && <PanelBoundary panel="more" t={t}><PhoneMore tabs={tabs} counts={{ sessions, agents: rows.length - sessions }} prefs={prefs} set={setPrefs} onJump={() => setJump(true)} paired={paired} t={t} /></PanelBoundary>}
          {chosen && (phone ? screen === "command" : screen !== "captures" && screen !== "settings") && <PanelBoundary panel="review" t={t}><DailyReview t={t} lang={lang} /></PanelBoundary>}
          {screen === "settings" && <PanelBoundary panel="settings" t={t}><Settings on={!assistant.ready ? undefined : paired ? "phone" : "pc"} prefs={prefs} set={setPrefs} t={t} lang={lang} health={phone ? undefined : live.health} onHealth={live.onHealth} onKeys={() => setHelp(true)} quiet={quiet} onQuiet={setQuiet} update={update} onUpdate={refreshUpdate} /></PanelBoundary>}
          {(chosen || looking || paired) && screen === "command" && s && <PanelBoundary panel="command" t={t}><Command canChat={!paired} s={s} live={live} now={now} t={t} lang={lang} level={prefs.level} assistant={prefs.assistant} onAssistant={(assistant) => setPrefs({ assistant })} pins={pins} chatLive={side.chat.live} picked={side.picked} onPick={side.setPicked} /></PanelBoundary>}
          {open && screen === "needs" && s && <PanelBoundary panel="needs" t={t}><NeedsTab s={s} live={live} t={t} lang={lang} pins={pins} /></PanelBoundary>}
          {open && screen === (phone ? "inbox" : "needs") && <PanelBoundary panel="inbox" t={t}><InboxView t={t} lang={lang} arrived={arrived} /></PanelBoundary>}
          {open && screen === "captures" && <PanelBoundary panel="captures" t={t}><Captures projects={s?.sessions.map((x) => x.project) ?? []} onChanged={() => void arrived.load()} now={now} phone={phone} t={t} lang={lang} /></PanelBoundary>}
          {open && screen === "sessions" && s && <PanelBoundary panel="sessions" t={t}><Sessions s={s} t={t} lang={lang} pins={pins} pc={!paired && !phone} /></PanelBoundary>}
          {open && screen === "agents" && s && <PanelBoundary panel="agents" t={t}><Agents s={s} t={t} lang={lang} live={live} pc={!paired && !phone} /></PanelBoundary>}
          {open && !paired && screen === "agents" && <PanelBoundary panel="tools" t={t}><Connections t={t} lang={lang} version={s?.to ?? ""} /></PanelBoundary>}
          {open && screen === "tasks" && <PanelBoundary panel="tasks" t={t}><Tasks t={t} lang={lang} version={s?.to ?? ""} /></PanelBoundary>}
          {open && !paired && !phone && screen === "plans" && <PanelBoundary panel="plans" t={t}><Plans t={t} lang={lang} godmode={live.control?.godmode === true} /></PanelBoundary>}
          {open && screen === "quota" && s && <PanelBoundary panel="quota" t={t}><Quota quota={s.quota} t={t} lang={lang} now={now} /></PanelBoundary>}
          {screen === "health" && <PanelBoundary panel="health" t={t}><Health h={live.health} onHealth={live.onHealth} t={t} lang={lang} /></PanelBoundary>}
          {open && screen === "security" && <PanelBoundary panel="security" t={t}><Security t={t} lang={lang} version={s?.to ?? ""} /></PanelBoundary>}
        </main>
      </div>
      {(chosen || looking) && !paired && s && <PanelBoundary panel="chat" t={t}><ChatDock watch={live.gateway} decisions={live.decisions} s={s} now={now} t={t} lang={lang} side={side} assistant={prefs.assistant} onAssistant={(assistant) => setPrefs({ assistant })} saved={prefs.chat} onSaved={(chat) => setPrefs({ chat })}
        voice={speechSupported(window as unknown as SpeechHost)} voiceOn={prefs.voice} onVoiceOn={() => setPrefs({ voice: true })} noticeSeen={prefs.launchNoticeSeen === true} onNoticeSeen={() => setPrefs({ launchNoticeSeen: true })} /></PanelBoundary>}
      {phone && <PhoneBar screen={screen} needs={needs} unread={unread} t={t} />}
    </div>
  );
}
