// The phase of a wait (lib/waiting.ts): "none" for the first 300 ms, then "mark", then "line" after 10 seconds, then "late" after a minute.
// It starts counting when `active` becomes true and goes back to "none" when it becomes false.
import { useEffect, useState } from "react";
import { LATE_MS, LINE_MS, SHOW_MS } from "../lib/waiting.ts";
import type { WaitPhase } from "../lib/waiting.ts";

export function useWaitPhase(active: boolean): WaitPhase {
  const [phase, setPhase] = useState<WaitPhase>("none");
  useEffect(() => {
    setPhase("none");
    if (!active) return;
    const a = window.setTimeout(() => setPhase("mark"), SHOW_MS);
    const b = window.setTimeout(() => setPhase("line"), LINE_MS);
    const c = window.setTimeout(() => setPhase("late"), LATE_MS);
    return () => { window.clearTimeout(a); window.clearTimeout(b); window.clearTimeout(c); };
  }, [active]);
  return active ? phase : "none";
}
