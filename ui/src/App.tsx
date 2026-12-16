import { useEffect, useState } from "react";
import { Agents } from "./components/Agents.tsx";
import { Connections } from "./components/Connections.tsx";
import { DailyReview } from "./components/DailyReview.tsx";
import { ChooseAssistant } from "./components/ChooseAssistant.tsx";
import { Command } from "./components/Command.tsx";
import { JumpBox } from "./components/JumpBox.tsx";
import { InboxView } from "./components/InboxView.tsx";
import { NeedsTab } from "./components/NeedsTab.tsx";
import { Quota } from "./components/Quota.tsx";
import { Security } from "./components/Security.tsx";
import { Sessions } from "./components/Sessions.tsx";
import { ShortcutsHelp } from "./components/ShortcutsHelp.tsx";
import { Settings } from "./components/Settings.tsx";
import { Tasks } from "./components/Tasks.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { UpdateBanner } from "./components/UpdateBanner.tsx";
import { useAlerts } from "./hooks/useAlerts.ts";
import { useLive } from "./hooks/useLive.ts";
import { useNow } from "./hooks/useNow.ts";
import { useQuiet } from "./hooks/useQuiet.ts";
import { isQuietAt } from "./lib/quiet.ts";
import { alertBody } from "./lib/why-now.ts";
import { useAssistantSync } from "./hooks/useAssistantSync.ts";
import { usePrefs } from "./hooks/usePrefs.ts";
import { useTab } from "./hooks/useTab.ts";
import { useUpdate } from "./hooks/useUpdate.ts";
import { clock } from "./lib/format.ts";
import { browserLang, dirOf, translate } from "./lib/i18n.ts";
import type { Key, T } from "./lib/i18n.ts";
import { toAsks, waitingCount } from "./lib/needs.ts";
import { pageTitle } from "./lib/inbox.ts";
import { splitMuted, toggleId } from "./lib/pins.ts";
import type { Pins } from "./lib/pins.ts";
import { visibleTabs } from "./lib/prefs.ts";
import { toRows } from "./lib/rows.ts";
import { isHelpKey, isTypingTarget } from "./lib/welcome.ts";
import { speechSupported } from "./lib/voice.ts";
import type { SpeechHost } from "./lib/voice.ts";

export function App() {
  const live = useLive();
  const now = useNow();
  const [prefs, setPrefs] = usePrefs();
  const assistantReady = useAssistantSync(prefs.assistant, (assistant) => setPrefs({ assistant }));
  // A session just started from the first screen: the command tab selects it.
  const [fresh, setFresh] = useState<string>();
  const chosen = prefs.assistant !== undefined;
  const lang = prefs.lang ?? browserLang(navigator.languages);
  const t: T = (key, vars) => translate(lang, key, vars);
  const tabs = visibleTabs(prefs.level, prefs.tabsOff);
  const tab = useTab(tabs);
  const [update, refreshUpdate] = useUpdate();
  const [jump, setJump] = useState(false);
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
  const linkWord = live.status === "lost" && live.lostAt !== undefined
    ? t("link.lost", { time: clock(new Date(live.lostAt).toISOString(), lang) })
    : t(live.status === "live" ? "link.live" : live.status === "denied" ? "link.deniedShort" : "link.connecting");
  const s = live.sitrep;
  const rows = s ? toRows(s) : [];
  const sessions = rows.filter((r) => r.key.startsWith("s:")).length;
  const needs = s ? waitingCount(s, live.decisions) : 0;
  const page = t(`tab.${tab}` as Key);
  useEffect(() => { document.title = pageTitle(needs, page); }, [needs, page]); // P2-042: the count in the browser tab
  // Opt-in notification and beep for a NEW Needs-you item (nothing leaves this machine).
  const [quiet, setQuiet] = useQuiet();
  const shownAsks = s ? splitMuted(toAsks(s), prefs.muted).shown : undefined;
  useAlerts(shownAsks?.map((a) => a.key), prefs, (n, fresh) => alertBody(n, shownAsks?.find((a) => a.key === fresh[fresh.length - 1]), t, lang),
    { now: isQuietAt(quiet, new Date(now)), passes: quiet.passes, digest: (n) => t("quiet.digest", { n }) });
  const pins: Pins = { muted: prefs.muted, pinned: prefs.pinned, onMute: (id) => setPrefs({ muted: toggleId(prefs.muted, id) }), onPin: (id) => setPrefs({ pinned: toggleId(prefs.pinned, id) }) };
  const dark = prefs.theme === "dark" || (prefs.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  return (
    <div className="grid min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Sidebar tabs={tabs} tab={tab} counts={{ sessions, agents: rows.length - sessions }} needs={needs} t={t} />
      <div className="min-w-0">
        {live.status === "denied" && <p role="alert" className="border-b-2 border-torii bg-raised px-4 py-3 text-sm font-semibold sm:px-6">{t("link.denied")}</p>}
        <UpdateBanner info={update} t={t} />
        <TopBar tabs={tabs} tab={tab} level={prefs.level} onLevel={(level) => setPrefs({ level })} link={live.status} linkWord={linkWord}
          needs={needs} onJump={() => setJump(true)} dark={dark} onTheme={() => setPrefs({ theme: dark ? "light" : "dark" })} t={t} />
        {jump && <JumpBox tabs={tabs} rows={rows} t={t} onClose={() => setJump(false)} />}
        {help && <ShortcutsHelp t={t} onClose={() => setHelp(false)} />}
        <main className="mx-auto max-w-[1600px] px-4 sm:px-6">
          {assistantReady && !chosen && tab !== "settings" && (
            <ChooseAssistant t={t} noticeSeen={prefs.launchNoticeSeen === true} onNoticeSeen={() => setPrefs({ launchNoticeSeen: true })}
              onPick={(assistant, session) => { setFresh(session); setPrefs({ assistant }); }} />
          )}
          {chosen && <DailyReview t={t} lang={lang} />}
          {tab === "settings" && <Settings prefs={prefs} set={setPrefs} t={t} onKeys={() => setHelp(true)} quiet={quiet} onQuiet={setQuiet} update={update} onUpdate={refreshUpdate} />}
          {chosen && tab === "command" && s && <Command s={s} live={live} now={now} t={t} lang={lang} level={prefs.level} voice={speechSupported(window as unknown as SpeechHost)} voiceOn={prefs.voice} onVoiceOn={() => setPrefs({ voice: true })} assistant={prefs.assistant} onAssistant={(assistant) => setPrefs({ assistant })} pins={pins} noticeSeen={prefs.launchNoticeSeen === true} onNoticeSeen={() => setPrefs({ launchNoticeSeen: true })} initialSession={fresh} />}
          {chosen && tab === "needs" && s && <NeedsTab s={s} live={live} t={t} lang={lang} pins={pins} />}
          {chosen && tab === "needs" && <InboxView t={t} lang={lang} version={s?.to ?? ""} />}
          {chosen && tab === "sessions" && s && <Sessions s={s} t={t} lang={lang} pins={pins} />}
          {chosen && tab === "agents" && s && <Agents s={s} t={t} lang={lang} />}
          {chosen && tab === "agents" && <Connections t={t} lang={lang} version={s?.to ?? ""} />}
          {chosen && tab === "tasks" && <Tasks t={t} lang={lang} version={s?.to ?? ""} />}
          {chosen && tab === "quota" && s && <Quota quota={s.quota} t={t} lang={lang} now={now} />}
          {chosen && tab === "security" && <Security t={t} lang={lang} version={s?.to ?? ""} />}
        </main>
      </div>
    </div>
  );
}
