import { useEffect } from "react";
import { Mark } from "./components/Mark.tsx";
import { Rows } from "./components/Rows.tsx";
import { useLive } from "./hooks/useLive.ts";
import { clock } from "./lib/format.ts";
import { browserLang, dirOf, translate } from "./lib/i18n.ts";
import type { Key } from "./lib/i18n.ts";
import { toRows } from "./lib/rows.ts";

export function App() {
  const live = useLive();
  const lang = browserLang(navigator.languages);
  const t = (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);
  const linkWord = live.status === "lost" && live.lostAt !== undefined
    ? t("link.lost", { time: clock(new Date(live.lostAt).toISOString(), lang) })
    : t(live.status === "live" ? "link.live" : live.status === "denied" ? "link.denied" : "link.connecting");
  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
      <header className="flex items-center gap-3 border-b border-hairline py-3">
        <Mark size={24} title="ZenArch" />
        <span className="font-semibold">ZenArch</span>
        <p role="status" aria-live="polite" className="ms-auto text-sm text-stone">{linkWord}</p>
      </header>
      <main className="py-4">
        {live.sitrep && <Rows rows={toRows(live.sitrep)} t={t} />}
      </main>
    </div>
  );
}
