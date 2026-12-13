// Browser notification and optional beep when a NEW item enters Needs you (decision in lib/alerts.ts).
import { useEffect, useRef } from "react";
import { decideAlert } from "../lib/alerts.ts";
import { beep, isAway } from "../lib/sound.ts";
import type { Prefs } from "../lib/prefs.ts";

export function useAlerts(keys: readonly string[] | undefined, prefs: Pick<Prefs, "notify" | "sound">, body: (n: number) => string): void {
  const prev = useRef<ReadonlySet<string> | undefined>(undefined);
  const last = useRef<number | undefined>(undefined);
  const text = useRef(body);
  text.current = body;
  const signature = keys?.join("\n");
  useEffect(() => {
    const now = Date.now();
    const d = decideAlert({ prev: prev.current, keys, notify: prefs.notify, sound: prefs.sound, away: isAway(), lastSoundAt: last.current, now });
    if (keys) prev.current = new Set(keys);
    if (d.sound) { last.current = now; beep(); }
    if (d.notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
      // The same tag makes a repeat replace the one on screen; a click brings this tab to the front.
      const n = new Notification("ZenArch", { body: text.current(keys?.length ?? d.fresh.length), tag: "zenarch-needs" });
      n.onclick = () => { window.focus(); n.close(); };
    }
  }, [signature, prefs.notify, prefs.sound]);
}
