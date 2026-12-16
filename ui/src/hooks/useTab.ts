// The open tab lives in the URL hash (#sessions), so the browser's back button and links work.
import { useEffect, useState } from "react";
import { screenOf } from "../lib/places.ts";
import type { Screen } from "../lib/places.ts";
import type { TabId } from "../lib/prefs.ts";

export function useTab(tabs: readonly TabId[], phone: boolean): Screen {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const onChange = () => setHash(location.hash.slice(1));
    addEventListener("hashchange", onChange);
    return () => removeEventListener("hashchange", onChange);
  }, []);
  return screenOf(hash, tabs, phone);
}
