// The shell of the phone layout (P6-005, board 16/12/2026: A): a slim top bar that stays in view with the title, the
// link state, the capture button (P6-066) and the emergency stop, and the bottom bar with the four places. The current place is told by a filled
// icon holder, a heavier word and aria-current, never by colour alone. While a text field has the on-screen keyboard
// the bottom bar steps aside (styles.css), so it never covers the field.
import { ChevronLeft, Compass, Ellipsis, Inbox, Mail } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Key, T } from "../lib/i18n.ts";
import { badge, placeOf, PLACES } from "../lib/places.ts";
import type { PlaceId, Screen } from "../lib/places.ts";
import type { LinkStatus } from "../lib/stream.ts";
import { CaptureButton } from "./CaptureButton.tsx";
import { Mark } from "./Mark.tsx";
import { Shape } from "./Status.tsx";
import { StopButton } from "./StopButton.tsx";

const ICON: Record<PlaceId, LucideIcon> = { needs: Inbox, command: Compass, inbox: Mail, more: Ellipsis };

interface HeadProps { screen: Screen; link: LinkStatus; linkWord: string; needs: number; projects: readonly (string | undefined)[]; onKept: () => void; t: T }

export function PhoneHeader({ screen, link, linkWord, needs, projects, onKept, t }: HeadProps) {
  const under = placeOf(screen) === "more" && screen !== "more";
  return (
    <header className="sticky top-0 z-30 flex min-h-(--head) flex-wrap items-center gap-2.5 border-b border-hairline bg-paper px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
      {under ? (
        <a href="#more" aria-label={t("places.back")} className="-ms-3 grid size-11 shrink-0 place-items-center rounded-full text-stone active:scale-[0.97]"><ChevronLeft size={22} className="rtl:rotate-180" aria-hidden /></a>
      ) : <Mark size={24} />}
      <div className="min-w-22 flex-1">
        <h1 className="truncate text-lg leading-6 font-semibold tracking-tight">{t(`tab.${screen}` as Key)}</h1>
        <p role="status" className="flex items-center gap-1.5 text-xs text-stone">
          {link !== "denied" && <Shape kind={link === "live" ? "working" : link === "lost" ? "stuck" : "idle"} />}
          <span className="truncate">{linkWord}</span>
        </p>
        <p className="sr-only" aria-live="polite">{needs > 0 ? t("top.waitSome", { n: needs }) : t("top.waitNone")}</p>
      </div>
      <CaptureButton projects={projects} onKept={onKept} t={t} />
      <StopButton t={t} compact />
    </header>
  );
}

interface BarProps { screen: Screen; needs: number; unread: number; t: T }

export function PhoneBar({ screen, needs, unread, t }: BarProps) {
  const here = placeOf(screen);
  return (
    <nav aria-label={t("nav.label")} className="phone-bar fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-paper px-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)]">
      <ul className="grid grid-cols-4">
        {PLACES.map((id) => {
          const Icon = ICON[id];
          const on = id === here;
          const n = id === "needs" ? needs : id === "inbox" ? unread : 0;
          return (
            <li key={id}>
              {/* A tap on the place you are in goes back to its top, as phones do. */}
              <a href={`#${id}`} aria-current={on ? (screen === id ? "page" : "true") : undefined} onClick={() => { if (screen === id) scrollTo(0, 0); }}
                className={`flex h-15 touch-manipulation flex-col items-center justify-center gap-0.5 text-xs transition-transform duration-150 active:scale-[0.97] motion-reduce:transition-none ${on ? "font-semibold text-ink" : "text-stone"}`}>
                <span className={`relative grid h-7 w-14 place-items-center rounded-full ${on ? "bg-ink text-paper" : ""}`}>
                  <Icon size={20} strokeWidth={1.75} aria-hidden />
                  {n > 0 && (
                    <span aria-hidden className={`absolute start-8 -top-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[11px] leading-none font-semibold tabular-nums ring-2 ring-paper ${id === "needs" ? "bg-torii text-on-accent" : "bg-strong text-paper"}`}>{badge(n)}</span>
                  )}
                </span>
                <span>{t(`tab.${id}` as Key)}</span>
                {n > 0 && <span className="sr-only">{id === "needs" ? t("needs.count", { n }) : t("places.unread", { n })}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
