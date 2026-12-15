# ZenArch visual identity

<img src="../assets/zenarch-mark-light.svg" alt="ZenArch mark: an arc above three dots" width="64">

The brand book for anyone who builds, designs or writes for ZenArch. The tokens are in [tokens.json](tokens.json) (source) and [tokens.css](tokens.css) (CSS custom properties); the logo files are in [docs/assets/](../assets/).

ZenArch is an open-source browser cockpit where one human supervises many AI coding agents. Its identity is calm, precise and plain: warm paper, near-black ink, one red-orange accent that always means the human.

## Name

ZenArch is said "Zen-Arc". Zen is calm: the cockpit stays quiet while many agents work. Arc is the arc that oversees, and also a story arc: work with a beginning, a middle and a hand-back to the human. Arch is architecture: the structure that holds the agents together. Write it exactly `ZenArch`, one word, capital Z and A. Never "Zen Arch", "ZENARCH" or "Zenarch".

## Mark: "Command deck"

An arc sits above three equal dots: the human in command above the agents. It is drawn on a 24-unit grid and stays legible at 16 px. Logo files are in [docs/assets/](../assets/).

- Use `zenarch-mark-light.svg` / `zenarch-logo-light.svg` on light grounds (`paper`, white) and the `-dark` files on dark grounds. Use `zenarch-favicon.svg` for tabs and app icons.
- Arc in `torii`, dots in `ink`. Never recolor the dots; never put the arc in another colour.
- One exception (board, 13/12/2026, #88): on the command map of the app, each session or agent node is the whole mark in its status colour (`moss`, `ochre`, `stone` or `torii`), always with a status shape and a name beside it. The logo of the app, the site and every document stays `ink` + `torii`.
- Clear space: at least one dot diameter on every side. Minimum size: 16 px.
- No gradients, no glow, no shadows, no outlines, no stretching or rotating.
- No blue-purple gradients and no robot, brain or sparkle clichés anywhere in ZenArch material.
- Rejected options, kept for the record: A "Zenith arch" (a gate with a dot above it) and B "Z-Arc" (a Z with an arc as its top bar). C won because it is the only one that shows the human-above-agents relationship at 16 px.

## Colour

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `ink` | #15171C | #F6F4EF | Primary text, the dots of the mark. |
| `paper` | #F6F4EF | #15171C | Page background. |
| `surface-raised` | #FFFFFF | #1E2128 | Cards and panels on `paper`. |
| `stone` | #6B6F76 | #9AA0A8 | Secondary text, captions, metadata. |
| `torii` | #D8432A | #FF6B4A | Accent: the arc of the mark, focus rings, one primary action per view, "needs you" emphasis. |
| `on-accent` | #FFFFFF | #15171C | Text on a `torii` fill. |
| `hairline` | #D9D5CB | #3A3F48 | Decorative dividers and card outlines only. |
| `border-strong` | #85898F | #6B7280 | Borders of inputs and controls (3:1 or more). |
| `surface-sunken` | #EDEAE2 | #101216 | Sidebar, wells and meter tracks, below `paper`. |
| `surface-overlay` | #FFFFFF | #262A32 | Drawers, popovers and the jump box. |
| `moss` | #2F7350 | #5FC08A | Status: working (filled dot). |
| `ochre` | #8A5A00 | #E4A84A | Status: stuck (triangle). |
| `ai` | #3B5998 | #8EA6E6 | Status: done (check mark). `ai` is Japanese indigo. |
| `auto` | #1F6690 | #72BDE6 | Status: auto run, the assistant carrying tasks on its own (board 15/12/2026). A calm sky blue of our own, kept apart from the `ai` indigo. |

Contrast, WCAG 2 (checked on `paper` / `surface-raised`):

- `ink`: 16.31 / 17.93 light, 16.31 / 14.66 dark. Pass.
- `stone`: 4.59 / 5.05 light, 6.80 / 6.11 dark. Pass for text.
- `torii` light: 4.02 on `paper`, 4.42 on `surface-raised`. Fails 4.5:1 for body text, so on light it is for marks, rings, icons and large text (24px+, or bold 19px+) only. Never set small text in `torii`; use `ink` and add a `torii` mark beside it. Dark: 6.36 / 5.72, passes for text.
- `on-accent` on `torii`: 4.42 light (large or bold 19px+ text only), 6.36 dark.
- `border-strong`: 3.20 / 3.52 light, 3.71 / 3.33 dark. Pass for controls. `hairline` (1.33 light, 1.69 dark) is decorative and never the only edge of a control.

Rules: text is `ink` or `stone` on `paper` or `surface-raised`. Use `torii` once per view for the single most important thing, and for focus (a solid 2 px ring in `torii`, at least 3:1 on every surface listed). Do not use `torii` for decoration or for any state other than "needs you".

Status colours (decided 13/12/2026, #88, replacing "no status colours" of 11/12/2026). They come from the same Japanese-garden family as `torii` and are tuned to the brand:

- `moss` = working, `ochre` = stuck, `ai` = done, `stone` = idle, `torii` = needs you and nothing else, `auto` = auto run (the assistant carries tasks on its own without the board; a night run is one example). `auto` is shown only from a real signal that such a run is working, never guessed.
- Each colour always travels with its shape and its word (filled dot, triangle, check mark, hollow dot, arc), so status reads without colour and with colour blindness.
- Contrast on `paper` / `surface-raised`: `moss` 5.18 / 5.69 light, 8.02 / 7.21 dark; `ochre` 5.39 / 5.93 light, 8.54 / 7.67 dark; `ai` 6.23 / 6.84 light, 7.47 / 6.71 dark; `auto` 5.68 / 6.25 light, 8.66 / 7.78 dark (5.20 on `surface-sunken` light, 6.94 on `surface-overlay` dark). All pass 4.5:1 for text in both themes. A tinted chip background is the hue at about 8% opacity on the surface.
- `surface-sunken`: `ink` 14.91:1 light, 17.06:1 dark. On light, `stone` (4.20:1) and `border-strong` (2.92:1) fail there, so no small `stone` text and no control edge on `surface-sunken` in light.
- `surface-overlay` dark: `ink` 13.09:1, `stone` 5.46:1, `moss` 6.44:1, `ochre` 6.85:1, `ai` 5.99:1.

The one exception to "torii once per view" is the godmode bar, which runs across every screen while godmode is on, together with the Needs you signals. Details in [docs/ui.md](../ui.md).

## Typography

Families, with system fallbacks: `sans` is Inter, "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif (Inter for Latin, IBM Plex Sans Arabic for Arabic); `mono` is "JetBrains Mono", ui-monospace, monospace. All three are SIL OFL 1.1. The app bundles the font files and serves them locally; it never loads fonts from a CDN (decided 11/12/2026, built 13/12/2026 in #68). Use `mono` for code, commands, agent logs, paths and identifiers; `sans` for everything else. Weights are 400 for text and 600 for headings and emphasis.

| Style | Size / line | Weight | Use |
| --- | --- | --- | --- |
| `caption` | 12 / 16 | 400 | Timestamps, labels, helper text, in `stone`. |
| `small` | 14 / 20 | 400 | Dense UI, tables, agent log lines. |
| `body` | 16 / 24 | 400 | Default reading text. |
| `h4` | 20 / 28 | 600 | Panel and card titles. |
| `h3` | 24 / 32 | 600 | Section titles. |
| `h2` | 32 / 40 | 600 | Page titles. |
| `display` | 48 / 52 | 600 | Cover and landing headline only. |

## Spacing and shape

Spacing steps: `space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-6` 24, `space-8` 32 (px). Use `space-4` as the default padding and `space-6` inside cards. Radii: `radius-sm` 4 for inputs and tags, `radius-md` 8 for buttons and cards, `radius-lg` 12 for panels and dialogs. Separate surfaces with `hairline` borders, not shadows.

## Voice

Plain, calm, honest. Short sentences. Say what happened and what the human can do next; never hype, never apologise theatrically, no exclamation marks, no emoji as decoration. Do not claim what the software does not yet do. Where a fact is unknown, write [TO VERIFY] or [TO COMPLETE] instead of guessing. The repository is in English. The product UI, once built, will ship in English and Arabic (right-to-left) and follow the browser language on first run; board documents are English and Arabic. Tagline: "One cockpit above all your AI agents. You stay in command."

## Open items

Decided 11/12/2026, see [docs/ui.md](../ui.md): shadcn-style components with [Lucide](https://lucide.dev) icons (ISC); fonts bundled with the app; theme follows the system with a manual switch.

- Motion: defined in [docs/ui.md](../ui.md#motion) (13/12/2026, #68).
- Font file sizes: listed in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md#fonts-bundled-with-the-ui).
