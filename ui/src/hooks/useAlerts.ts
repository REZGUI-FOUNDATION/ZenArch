// Browser notification and optional beep when a NEW item enters Needs you (decision in lib/alerts.ts).
// The body ends with "why now?" of the newest item (P2-093). Quiet hours (P2-092, lib/quiet.ts) hold these alerts and send one digest notification when they end.
import { useEffect, useRef } from "react";
import { decideAlert } from "../lib/alerts.ts";
import { PHONE_QUERY } from "../lib/places.ts";
import { applyQuiet } from "../lib/quiet.ts";
import type { PassLevel } from "../lib/quiet.ts";
import { beep, isAway } from "../lib/sound.ts";
import type { Prefs } from "../lib/prefs.ts";

function show(body: string, tag: string): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  // The same tag makes a repeat replace the one on screen; a click brings this tab to the front, on a phone at Needs you.
  let n: Notification;
  try {
    n = new Notification("ZenArch", { body, tag });
  } catch {
    // silent: Chrome on Android allows these from a service worker only; PushSetting is the phone's way
    return; // Chrome on Android allows these from a service worker only (PushSetting.tsx is the phone's way)
  }
  n.onclick = () => { window.focus(); if (matchMedia(PHONE_QUERY).matches) location.hash = "needs"; n.close(); };
}

export function useAlerts(keys: readonly string[] | undefined, prefs: Pick<Prefs, "notify" | "sound">, body: (n: number, fresh: readonly string[]) => string, quiet: { now: boolean; passes: PassLevel; digest: (n: number) => string }): void {
  const prev = useRef<ReadonlySet<string> | undefined>(undefined);
  const last = useRef<number | undefined>(undefined);
  const held = useRef(0);
  const text = useRef(body);
  text.current = body;
  const digestText = useRef(quiet.digest);
  digestText.current = quiet.digest;
  const signature = keys?.join("\n");
  useEffect(() => {
    const now = Date.now();
    const d = decideAlert({ prev: prev.current, keys, notify: prefs.notify, sound: prefs.sound, away: isAway(), lastSoundAt: last.current, now });
    const q = applyQuiet(d, quiet.now, quiet.passes, held.current);
    held.current = q.held;
    if (keys) prev.current = new Set(keys);
    if (q.sound) { last.current = now; beep(); }
    if (q.notify) show(text.current(keys?.length ?? d.fresh.length, d.fresh), "zenarch-needs");
    if (q.digest > 0 && prefs.notify) show(digestText.current(q.digest), "zenarch-digest");
  }, [signature, prefs.notify, prefs.sound, quiet.now, quiet.passes]);
}
