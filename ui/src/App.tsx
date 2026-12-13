import { useEffect } from "react";
import { Mark } from "./components/Mark.tsx";
import { NeedsYou } from "./components/NeedsYou.tsx";
import { Report } from "./components/Report.tsx";
import { Rows } from "./components/Rows.tsx";
import { TopLine } from "./components/TopLine.tsx";
import { useLive } from "./hooks/useLive.ts";
import { useNow } from "./hooks/useNow.ts";
import { usePrefs } from "./hooks/usePrefs.ts";
import { clock } from "./lib/format.ts";
import { browserLang, dirOf, translate } from "./lib/i18n.ts";
import type { T } from "./lib/i18n.ts";
import { toAsks, waitingCount } from "./lib/needs.ts";
import { toRows } from "./lib/rows.ts";

export function App() {
  const live = useLive();
  const now = useNow();
  const [prefs] = usePrefs();
  const lang = prefs.lang ?? browserLang(navigator.languages);
  const t: T = (key, vars) => translate(lang, key, vars);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);
  const linkWord = live.status === "lost" && live.lostAt !== undefined
    ? t("link.lost", { time: clock(new Date(live.lostAt).toISOString(), lang) })
    : t(live.status === "live" ? "link.live" : live.status === "denied" ? "link.denied" : "link.connecting");
  const s = live.sitrep;
  const rows = s ? toRows(s) : [];
  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
      <header className="flex items-center gap-3 border-b border-hairline py-3">
        <Mark size={24} title="ZenArch" />
        <span className="font-semibold">ZenArch</span>
        <p role="status" aria-live="polite" className="ms-auto text-sm text-stone">{linkWord}</p>
      </header>
      {s && (
        <main>
          <TopLine quota={s.quota} waiting={waitingCount(s)} sessions={rows.filter((r) => r.key.startsWith("s:")).length}
            agents={rows.length - rows.filter((r) => r.key.startsWith("s:")).length} updated={s.to} t={t} lang={lang} />
          <div className="py-4"><Rows rows={rows} t={t} /></div>
          <div className="grid grid-cols-1 gap-8 border-t border-hairline py-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <Report s={s} t={t} lang={lang} />
            <aside><NeedsYou asks={toAsks(s)} t={t} lang={lang} live={live} now={now} /></aside>
          </div>
        </main>
      )}
    </div>
  );
}
