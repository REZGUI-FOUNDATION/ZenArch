// Preferences live in the browser's localStorage; the theme is set on <html> (CSS follows the system when unset).
import { useEffect, useState } from "react";
import { PREFS_KEY, parsePrefs, themeAttr } from "../lib/prefs.ts";
import type { Prefs } from "../lib/prefs.ts";

function load(): Prefs {
  try {
    return parsePrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return parsePrefs(null);
  }
}

export type SetPrefs = (change: { [K in keyof Prefs]?: Prefs[K] | undefined }) => void;

export function usePrefs(): [Prefs, SetPrefs] {
  const [prefs, setPrefs] = useState(load);
  useEffect(() => {
    const attr = themeAttr(prefs.theme);
    if (attr) document.documentElement.dataset["theme"] = attr;
    else delete document.documentElement.dataset["theme"];
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // silent: storage is full or blocked: the choice holds until the page closes
    }
    // The sign-in page (server-rendered, no script) reads the language from this cookie.
    if (prefs.lang !== undefined) document.cookie = `zenarch_lang=${prefs.lang}; SameSite=Strict; Path=/; Max-Age=31536000`;
  }, [prefs]);
  return [prefs, (change) => setPrefs((p) => ({ ...p, ...change }) as Prefs)];
}
