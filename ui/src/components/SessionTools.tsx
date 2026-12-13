// Two small toggles on a session: Pin (keeps it at the top) and Mute (hides it from Needs you, alerts and sound).
import { Bell, BellOff, Pin } from "lucide-react";
import type { T } from "../lib/i18n.ts";
import type { Pins } from "../lib/pins.ts";

export function SessionTools({ session, pins, t }: { session: string; pins: Pins; t: T }) {
  const pinned = pins.pinned.includes(session);
  const muted = pins.muted.includes(session);
  const btn = (on: boolean) => `grid size-7 place-items-center rounded-md border hover:border-ink ${on ? "border-ink text-ink" : "border-transparent text-stone"}`;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <button type="button" aria-pressed={pinned} title={t(pinned ? "pins.unpin" : "pins.pin")} aria-label={t(pinned ? "pins.unpin" : "pins.pin")} onClick={() => pins.onPin(session)} className={btn(pinned)}>
        <Pin size={14} aria-hidden />
      </button>
      <button type="button" aria-pressed={muted} title={t(muted ? "pins.unmute" : "pins.mute")} aria-label={t(muted ? "pins.unmute" : "pins.mute")} onClick={() => pins.onMute(session)} className={btn(muted)}>
        {muted ? <BellOff size={14} aria-hidden /> : <Bell size={14} aria-hidden />}
      </button>
    </span>
  );
}
