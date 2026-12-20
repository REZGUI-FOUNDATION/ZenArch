# ZenArch UI rules (reference for `zenarch-design`)

A short index of `docs/ui.md` and `docs/brand/README.md`. Read the full sections there before changing a screen; this file only points and summarises.

## History of decisions

| Date | Decision |
|---|---|
| 11/12/2026 | Logo C "Command deck" chosen (rejected: A "Zenith arch", B "Z-Arc"). Palette ink/paper/torii/stone. UI discussion R-40 closed: layout A, three view levels, UI language follows the browser, IBM Plex Sans Arabic, fonts bundled, theme follows the system, godmode bar, Lucide icons. |
| 13/12/2026 | #68: UI built, fonts bundled, motion defined. #88: status colours from the brand family (moss, ochre, ai, stone, torii) replace "no status colours"; command-screen redesign (mockup v3); map nodes as marks in status colour. |
| 15/12/2026 | `auto` status colour; project folders, containers, centre glow, alert paths on the map; Needs-you tab. |
| 16/12/2026 | Phone layout A. |
| 18/12/2026 | Godmode switch is one switch with the chat permission mode. |

## Command screen (layout A, `docs/ui.md` "The command screen")

Sidebar (mark, tabs in groups Watch and Trust with counts, "On the road" greyed items with their roadmap phase) · top bar (title, what waits, Jump to Ctrl+K, level switch, Live, bell, theme) · tiles (Needs you in torii with oldest wait, Working, Stuck, Idle, Claude quota as ink meters) · command map · Needs you column (single inbox) · Activity · sessions and agents rows · situation report · chat dock (button, side panel or full page). Below `lg`: Needs you and Activity before the map. RTL mirrors everything; Needs you moves left. Rejected: layout B.

## Command map (`docs/ui.md` "The command map")

Assistant at the centre as the full mark in brand colours; hubs on a ring; nodes = mark in status colour + badge + name; needs-you = dashed torii thread; centre glow by most urgent state (torii > ochre > auto > moss > stone); alert paths in the node's colour, opacity only; rubbery curved links; readable at fit; max 30 nodes ("+N idle not drawn"); zoom, pan, rotate, labels stay upright.

## Three view levels

Central Command (default, five sections at most), Operations room, Headquarters (drag, reorder, saved layout; own pointer-and-keyboard code, no library). Every tab can be turned off.

## Needs-you tab and phone

- Desktop: list + pane; answer Allow or Deny with a note; keys J/K/A/D; selection moves to the next item after an answer.
- Below `lg`: one card at a time, Previous/Next, 44 px targets.
- Phone (< 640 px): four places at the bottom (Needs you default, Command, Inbox, More); top bar with title, link state, capture +, Stop; decision card edge to edge, Allow/Deny 56 px high, taps ignored in the first 0.4 s of a new card; 16 px fields so the page does not zoom.

## Godmode bar, stop button, mode switch

- Godmode on: a torii bar across the top of every screen with time left and "Turn off"; cannot be hidden. It is the only exception to "torii once per view"; while it shows, other torii is limited to the Needs-you mark and focus rings.
- "Stop everything" in the top bar on every tab and width; one confirm; "Stopped" = square shape + word + Resume.
- Mode switch: "Godmode: on / off / off (stopped)" with a shield shape and the word.

## Connection states

One word with its shape, fixed width: Connecting, Live, Lost, Repairing, Restored, Needs you, Signed out, Stopped. Lost connection: a card over the page with the try count and Retry; screen readers hear each change once.

## Contrast (WCAG 2, on paper / surface-raised)

| Token | Light | Dark |
|---|---|---|
| ink | 16.31 / 17.93 | 16.31 / 14.66 |
| stone | 4.59 / 5.05 | 6.80 / 6.11 |
| torii | 4.02 / 4.42 (large text only) | 6.36 / 5.72 |
| on-accent on torii | 4.42 (large or bold 19 px+) | 6.36 |
| border-strong | 3.20 / 3.52 | 3.71 / 3.33 |
| moss | 5.18 / 5.69 | 8.02 / 7.21 |
| ochre | 5.39 / 5.93 | 8.54 / 7.67 |
| ai | 6.23 / 6.84 | 7.47 / 6.71 |
| auto | 5.68 / 6.25 | 8.66 / 7.78 |

`surface-sunken` light: stone 4.20, border-strong 2.92 (both fail there).

## Open items and observed gaps `[TO VERIFY]`

- Brand tagline: brand book and `site/` h1 say "One cockpit above all your AI agents. You stay in command."; README (13/12/2026) says "The human gateway to everything." Ask which is the brand line.
- Shape of the `auto` status (colour and word are defined, the shape is not written in `docs/ui.md`).
- Server texts stay English in the Arabic UI until the server sends codes.
- Code drift seen while writing this skill: `ui/src/components/Dialog.tsx` uses `shadow-2xl`, while the brand book says "separate surfaces with hairline borders, not shadows". Not a rule change; check with the board before fixing either way.
