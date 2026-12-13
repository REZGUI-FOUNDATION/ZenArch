import { useEffect } from "react";
import { Agents } from "./components/Agents.tsx";
import { Command } from "./components/Command.tsx";
import { Header } from "./components/Header.tsx";
import { Security } from "./components/Security.tsx";
import { Sessions } from "./components/Sessions.tsx";
import { Settings } from "./components/Settings.tsx";
import { useLive } from "./hooks/useLive.ts";
import { useNow } from "./hooks/useNow.ts";
import { usePrefs } from "./hooks/usePrefs.ts";
import { useTab } from "./hooks/useTab.ts";
import { clock } from "./lib/format.ts";
import { browserLang, dirOf, translate } from "./lib/i18n.ts";
import type { T } from "./lib/i18n.ts";
import { visibleTabs } from "./lib/prefs.ts";
import type { TabId } from "./lib/prefs.ts";

/** Tabs built so far; the rest of part 1.9 adds to this list. */
const BUILT: readonly TabId[] = ["command", "sessions", "agents", "security", "settings"];

export function App() {
  const live = useLive();
  const now = useNow();
  const [prefs, setPrefs] = usePrefs();
  const lang = prefs.lang ?? browserLang(navigator.languages);
  const t: T = (key, vars) => translate(lang, key, vars);
  const tabs = visibleTabs(prefs.level, prefs.tabsOff).filter((id) => BUILT.includes(id));
  const tab = useTab(tabs);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);
  const linkWord = live.status === "lost" && live.lostAt !== undefined
    ? t("link.lost", { time: clock(new Date(live.lostAt).toISOString(), lang) })
    : t(live.status === "live" ? "link.live" : live.status === "denied" ? "link.denied" : "link.connecting");
  const s = live.sitrep;
  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
      <Header tabs={tabs} tab={tab} level={prefs.level} onLevel={(level) => setPrefs({ level })} link={live.status} linkWord={linkWord} t={t} />
      <main>
        {tab === "settings" && <Settings prefs={prefs} set={setPrefs} t={t} />}
        {tab === "command" && s && <Command s={s} live={live} now={now} t={t} lang={lang} />}
        {tab === "sessions" && s && <Sessions s={s} t={t} lang={lang} />}
        {tab === "agents" && s && <Agents s={s} t={t} lang={lang} />}
        {tab === "security" && <Security t={t} lang={lang} version={s?.to ?? ""} />}
      </main>
    </div>
  );
}
