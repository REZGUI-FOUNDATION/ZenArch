---
name: zenarch-design
description: Load before ANY visual, brand or UI work on ZenArch: the web UI in ui/, the site in site/, README or social images, diagrams, logo or icon use, colours, fonts, status marks, icons, motion, layout, phone layout, or any screen or asset that shows the ZenArch name or mark. Not for REZGUI (use rezgui-design) or REZGUI LAB (use rezguilab-design).
---

# ZenArch design

ZenArch's identity is calm, precise and plain: warm paper, near-black ink, one red-orange accent (`torii`) that always means **the human is needed**.

Source of truth, in this repo: `docs/brand/README.md` (brand book), `docs/brand/tokens.json` (source) and `tokens.css`, `docs/ui.md` (how the UI uses them), `ui/src/styles.css` (Tailwind 4 theme mapped to the tokens). If this skill and those files disagree, the files win; flag the gap. Do not add rules: every rule here comes from those files and recorded maintainer decisions. Undecided details are `[TO VERIFY]`.

## 1. Name and tagline

- Write `ZenArch`: one word, capital Z and A. Never "Zen Arch", "ZENARCH" or "Zenarch". Said "Zen-Arc".
- Public tagline (README, 13/12/2026): "The human gateway to everything." Doctrine line: "a harness, not a model".
- The brand book still lists "One cockpit above all your AI agents. You stay in command." (also the `site/` h1). Which line is the brand tagline: `[TO VERIFY]`; follow the README for new material.

## 2. Mark: "Command deck"

An arc above three equal dots: the human in command above the agents. 24-unit grid, legible at 16 px.

| File | Use |
|---|---|
| `docs/assets/zenarch-mark-light.svg`, `zenarch-logo-light.svg` | light grounds (paper, white) |
| `docs/assets/zenarch-mark-dark.svg`, `zenarch-logo-dark.svg` | dark grounds |
| `docs/assets/zenarch-favicon.svg` | tabs and app icons |
| `ui/public/icon.svg`, `assets/zenarch-app-icon.svg`, `assets/zenarch-256.png`, `assets/zenarch.ico` | app and launcher icons |
| `docs/assets/social.png` | social preview |

- Arc in `torii`, dots in `ink`. Never recolour the dots or put the arc in another colour.
- Only exception (13/12/2026, #88): on the command map, each session or agent node is the whole mark in its status colour, always with a status shape and a name. The app logo, the site and every document stay ink + torii.
- Clear space: one dot diameter on every side. Minimum size 16 px.
- No gradients, glow, shadows, outlines, stretching or rotating.
- No blue-purple gradients, no robot, brain or sparkle clichés anywhere.
- Small map badges are circles, never the arc. The arc stays in big marks, tiles, chips and Needs-you headings.

## 3. Colour tokens

CSS variables are unprefixed (`--paper`, `--torii`, ...); Tailwind names in `ui/src/styles.css`: `paper`, `raised`, `ink`, `stone`, `torii`, `on-accent`, `hairline`, `strong`, `sunken`, `overlay`, `moss`, `ochre`, `ai`, `auto`. Always use tokens, never raw hex.

| Token | Light | Dark | Use |
|---|---|---|---|
| `ink` | #15171C | #F6F4EF | primary text, dots of the mark |
| `paper` | #F6F4EF | #15171C | page background |
| `surface-raised` | #FFFFFF | #1E2128 | cards and panels |
| `surface-sunken` | #EDEAE2 | #101216 | sidebar, wells, meter tracks |
| `surface-overlay` | #FFFFFF | #262A32 | drawers, popovers, jump box |
| `stone` | #6B6F76 | #9AA0A8 | secondary text, captions, idle |
| `torii` | #D8432A | #FF6B4A | arc, focus rings, one primary action per view, "needs you" |
| `on-accent` | #FFFFFF | #15171C | text on a torii fill |
| `hairline` | #D9D5CB | #3A3F48 | decorative dividers, card outlines only |
| `border-strong` | #85898F | #6B7280 | input and control borders |
| `moss` | #2F7350 | #5FC08A | status Working |
| `ochre` | #8A5A00 | #E4A84A | status Stuck |
| `ai` | #3B5998 | #8EA6E6 | status Done (Japanese indigo) |
| `auto` | #1F6690 | #72BDE6 | status Auto run, only from a real recorded run |

Hard rules:
- `torii` means one thing: the human is needed. Never decoration, never another state. Once per view (exception: the godmode bar, see `references/ui-rules.md`).
- Light `torii` fails 4.5:1 (4.02 on paper): on light themes never small text in torii; marks, rings, icons and large text (24 px, or bold 19 px+) only. Use ink text with a torii mark beside it.
- `hairline` is never the only edge of a control (use `border-strong`).
- On light `surface-sunken`: no small `stone` text and no control edge.
- Tinted chip background = the hue at about 8 % opacity.

## 4. Status: colour + shape + word, always together

| Status | Shape | Colour | Word |
|---|---|---|---|
| Working | filled dot | moss | Working |
| Idle | hollow dot | stone | Idle |
| Stuck | triangle | ochre | Stuck |
| Done | check mark | ai | Done |
| Needs you | torii arc (map badge: filled torii circle with ring) | torii | Needs you |
| Auto run | `[TO VERIFY]` shape (not in docs/ui.md) | auto | Auto run |

Errors are said in words with what the human can do next. Colour never travels alone.

## 5. Typography

- `sans`: Inter, "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif (Inter Latin, Plex Arabic). `mono`: "JetBrains Mono" for code, commands, logs, paths, identifiers. All OFL 1.1.
- Fonts are bundled and served from 127.0.0.1. Never Google Fonts or any CDN.
- Weights 400 text, 600 headings and emphasis.
- Scale (size/line): caption 12/16 (stone), small 14/20, body 16/24, h4 20/28, h3 24/32, h2 32/40, display 48/52 (cover and landing only).

## 6. Spacing, shape, components

- Spacing: 4, 8, 12, 16, 24, 32 px (`space-1..8`); default padding 16, inside cards 24.
- Radii: `radius-sm` 4 inputs and tags, `radius-md` 8 buttons and cards, `radius-lg` 12 panels and dialogs.
- Separate surfaces with hairline borders, not shadows.
- Stack: React 19, Tailwind 4, shadcn-style components; icons Lucide (ISC), imported one by one; an icon never carries meaning alone (word or accessible label).
- One primary action per view in torii; other controls neutral with `border-strong` edges. Phone: Allow/Deny targets 44 px below `lg`, decision card buttons 56 px high.
- Focus: solid 2 px torii ring on every interactive element.
- Honest cells: a value, a zero, "not recorded" with the reason, or an inferred value marked as inferred. Never a placeholder that looks like data.
- Budget: initial JS 300 KB gzip max (`npm run ui:budget`); no external network calls.

## 7. Motion

Little, and only where it answers the human: panel glide 220 ms `cubic-bezier(0.23, 1, 0.32, 1)` (transform only), press scale 0.97, hover changes colour only. Map loops only: working breathes 3.2 s, needs-you pulses 2.4 s. Drawers and jump box slide 220 ms. Keyboard actions not animated. All off under `prefers-reduced-motion: reduce`.

## 8. Theme, language, direction

Theme follows the OS with a manual switch; light and dark only. UI in English and Arabic, follows the browser language; Arabic is full RTL (mirrored layout, logical properties like `margin-inline-start`, numbers and code stay LTR). Repository docs in English.

## 9. Voice

Plain, calm, honest; short sentences; say what happened and what the human can do next. No hype, no theatrical apology, no exclamation marks, no decorative emoji. Never claim what the software does not do yet. Unknowns: `[TO VERIFY]` / `[TO COMPLETE]`.

## 10. Do / don't

Do: tokens only; mark files as they are; shape + word with every status; torii only for the human; bundled fonts; Lucide with labels; check light, dark, RTL, reduced motion and phone width (< 640 px).
Don't: torii for decoration, errors or success; small torii text on light; shadows to separate surfaces; CDN fonts or remote icons; recoloured dots; AI clichés; REZGUI's cedar green in ZenArch UI.

## Before you deliver

1. Contrast against the brand book; 2. layout and screens against `docs/ui.md`; 3. `npm run ui:budget` for UI changes; 4. list every `[TO VERIFY]`; 5. new UI ideas are discussed with the board before building.

More: `references/ui-rules.md` (screen layout, command map, Needs-you, phone, godmode bar, stop button, connection states, contrast numbers, history, open items).
