# ZenArch user interface

The reference for building the ZenArch web UI (roadmap part 1.9). It records the design decisions the maintainers settled on 11/12/2026, before the UI code was written. Colours, type and spacing come from the [brand book](brand/README.md) and its [tokens](brand/tokens.json); this file says how they are used on screen.

Built in part 1.9 (issue #68) in `ui/`. Where a detail is still open, it is marked `[TO VERIFY]`.

## Build and run

- Installed package: the UI ships prebuilt; `zenarch` serves it and opens the browser, `zenarch demo` shows fake data.
- From a clone: `npm run ui:install` once, then `npm run ui:build`: Vite writes the static files to `ui/dist` (git-ignored).
- `npm run serve` serves `ui/dist` on `127.0.0.1:3700`; open the start URL it prints.
- `npm run zenarch -- status` prints the situation report in the terminal (`--json` for JSON), without the server.
- `npm run zenarch -- demo` serves fake sessions and a fake company with a live writer on `127.0.0.1:3701`, so you can see every screen with no real agents (temp folder, never your real data).
- `npm run ui:budget` checks the initial JavaScript (300 KB gzip at most) and refuses external references; CI runs it.
- Pure UI logic lives in `ui/src/lib` without DOM types and is tested by `npm test` with `node:test`.

## Platform and budget

- The browser is the only platform: a local web app on `127.0.0.1:3700`. No desktop shell (no Electron, no Tauri). The phone uses the same web UI later (phase 6).
- Stack: React 19, Tailwind 4 and shadcn-style components, built by Vite into static files served by the ZenArch core.
- Initial JavaScript: 300 KB or less, compressed. Font files do not count toward this budget.
- No hidden network calls. The UI loads nothing from outside the machine: no web fonts from a CDN, no analytics, no remote icons.

## The command screen (layout A, redesign of 13/12/2026)

The first screen is the command screen. Its spirit is "the human talks to the lead, and one inbox holds everything that needs the human". The board approved mockup v3 of the redesign on 13/12/2026 (#88); this is what it looks like now.

```
+---------+----------------------------------------------------------+
| sidebar | top bar: page title + what waits . Jump to (Ctrl K) .    |
|  mark   |          level switch . Live . bell . theme              |
| Command +----------------------------------------------------------+
| Watch   | tiles: Needs you . Working . Stuck . Idle . Claude quota |
| Trust   +-------------------------------------+--------------------+
| On the  | Command map                         | Needs you          |
|  road   |  (your assistant in the centre,     | (single inbox)     |
|  (grey, |   zoom and pan)                     +--------------------+
|  phase) +-------------------------------------+ Activity           |
|         | Sessions and agents (status chips)  | (newest first)     |
|         +-------------------------------------+--------------------+
|         | situation report                                         |
|         | (the chat dock: a button, a side panel or the full page) |
+---------+----------------------------------------------------------+
```

- **Sidebar:** the mark, the tabs in groups (Watch, Trust) with their counts, and "On the road": greyed items with the roadmap phase that brings them (nothing hidden, ROADMAP rule 12). Below `lg` the tabs move into the top bar.
- **Tiles:** one tile per state with its shape, word, number and the split into sessions and agents; the Needs you tile alone is in `torii` and shows the oldest wait. The quota tile has the two windows as ink meters.
- **Command map:** see the next section.
- **Activity:** the newest events from `GET /api/activity` in words (ran Bash, edited a file, asked permission). The server sends allow-listed fields only, never prompts or commands.
- **Jump box:** Ctrl+K (Cmd+K) or the "Jump to" button: pages, sessions and agents, filtered as you type.
- **Bell:** the count of what needs you, on a `torii` circle. Browser notifications are opt-in in Settings, off by default, shown by the browser only. Quiet hours (P2-092), off until set, hold them except critical alerts (or down to the level the human picks) and send one digest notification when the hours end; the held count lives in the open tab only. Every Needs-you item and notification says "why now?" in one line: the level, what asked and how long it waited (P2-093).
- **Chat:** one chat panel above every tab (`ChatDock`), folded to a button, at the side or full page ([chat.md](chat.md), "The chat in three sizes"). By default your own Claude Code answers there, run headless with no terminal (board amendment of 18/12/2026); permission requests show as cards in the chat and in Needs you; a long reply is cut only after about 5 minutes of silence (60 minutes at most) and a cut reply keeps **Continue**; a message typed during a reply waits and goes after it. Enter sends, Shift+Enter adds a line. A local model gateway can answer instead ([local-model.md](local-model.md)). Advanced: when channels are available for your account, a live channel session picked in **Chats** answers through its channel.
- **Below `lg`:** Needs you and Activity come before the map, the map is shorter and the tiles take two columns.

## The command map

- Your assistant sits in the centre: the full ZenArch mark in its brand colours. Clicking it (or Enter) opens the **assistant briefing**, a drawer built from the situation report by a fixed template: what waits for you, what is stuck, how many work and what they did, the quota. The briefing uses no model; to talk, use the chat.
- Hubs on a wide ring are projects (sessions) and agent companies (agents). Each session or agent hangs from its hub as the ZenArch mark in its status colour, with a small badge and its name. Needs-you nodes get a dashed `torii` thread and a faint `torii` curve to the centre.
- **Project folders** (board 15/12/2026): when the sessions of a tool sit in two or more project folders, the tool links to one folder node each (a small folder shape in the colour of its loudest session, with the badge and the folder name), and each session hangs from its folder; with one folder the level is merged and the sessions link to the tool. The label is the last segment of the path; the full path is only in the folder node's title (P1-092), and two folders with the same last name stay two nodes. The full path comes only in the report the local page reads on 127.0.0.1 (`/api/sitrep` and its live stream); the MCP tools, `zenarch status` and the copied report never carry it.
- **Containers** (board 15/12/2026): each container of a tool (an agent company of an orchestrator) is its own hub, so two companies never mix. The container's name sits above its top agent (the one with the largest tree) in a small `stone` italic pill, apart from the agent's own name; under a closed hub it is a second line under the tool name. Long names end with an ellipsis; the full name is in the title.
- **Centre glow** (board 15/12/2026): a soft halo behind the centre in the overall state, the most urgent wins: `torii` when something needs you or an agent reports an error (an error needs the human), `ochre` when something is stuck or a quota window is at 90 % or more before its reset, `moss` when work runs, a barely visible `stone` when idle. Blue (`auto`, state word "Auto run") means the assistant carries tasks on its own without the board; it ranks below stuck and above working, and shows only from a recorded auto run (`zenarch run start`, P1-089; see [automation.md](automation.md)) and goes back when the run ends or its time limit passes. The state word is in the centre's title and label and in the legend. A change crossfades by opacity; only "needs you" breathes slowly; static under reduced motion.
- **Direct link** (P1-077): a torii-red dashed link from the centre straight to one agent, for one minute after the centre contacted it directly. The source today is a cockpit chat message sent to one session (`contact.direct` in the journal, recorded through the event bus and the audit log). It is drawn straight, yet it is still a route through ZenArch (AGENTS.md rule 14); its label says so. Agents of an agent company get no direct link yet: the adapter is read only, and an assignment made inside the orchestrator does not pass through ZenArch.
- **Badges** (board decision 3, 13/12/2026): circles, never the arc, on small badges. Needs you = filled `torii` circle with a thin ring; Working = filled `moss` dot; Stuck = `ochre` triangle; Idle = hollow `stone` circle. The arc stays in the big marks, tiles, chips and the Needs you headings.
- **Alert paths** (P1-086, board 15/12/2026): the links from the centre down to a node that needs you or is stuck take its colour all the way (`torii` dashed for needs you, `ochre` for stuck; needs you wins on a shared link), and that node glows softly in its colour; a closed container that hides one glows instead. Other links stay neutral. Opacity only, no motion (`ui/src/lib/alert-path.ts`).
- **Rubbery links** (P1-084): every link is a curve that bends about a sixth of its length at rest, each to its own side (from its key, so neighbours do not swirl one way); while a node moves, the middle of its links trails behind (`ui/src/lib/curve.ts`).
- **Readable at fit** (P1-083): when the whole map is fit into a small panel, the glyphs grow back up to 1.6 times and the names up to 4 times, so they stay readable on screen; positions never change. Tool names always show. Any other name that would overlap a tool name, a louder name or another node is not drawn (loudest first: containers, then needs you, stuck, working, idle); it stays in the node's title (`ui/src/lib/legible.ts`).
- The layout is pure and deterministic (`ui/src/lib/map.ts`): the same rows give the same picture in any order. At most 30 nodes are drawn; the quietest idle ones are folded into "+N idle not drawn".
- Scroll to zoom at the pointer, drag to move, the +, - and fit buttons, or the keys + - 0. The view follows the data until the user moves it.
- Shift+drag, right-drag or a two-finger twist turns the map; [ and ] turn by 15 degrees; the compass button or N goes back to north. Labels stay upright (`ui/src/lib/rotate.ts`).
- Tools from the adapter catalog that are not connected are not drawn. One "+" add slot sits in the widest gap of the first ring, on a thin dashed stone line that is not a route (rule 14). It opens a picker with each tool's role, status and official page; installing comes with the install wizard, after 0.1.
- Headquarters has the map, the rows, Needs you, Activity and the other sections as panels.

Earlier notes on layout A, still true:

- **Centre:** the situation report. The chat is no longer in the centre: it is the chat panel above every tab (see "Chat" above).
- **Needs you:** a side column, the human's single inbox. Each card offers two to four ready choices and one click decides (Allow, or Deny with a note; see the Needs-you tab below).
- **Rows above:** one row per lead or agent, with its status. The list must stay readable with 30 sessions.
- In right-to-left languages the whole layout mirrors: the Needs you column moves to the left.

Rejected for the record: layout B (the agent table in the centre and the chat in a side drawer) and a mix of A in simple mode with B in advanced mode.

## The Needs-you tab (phase 2, board decision 1 of 15/12/2026)

The human's inbox as a page of its own (`ui/src/components/NeedsTab.tsx`, design note [P2-decisions.md](design/P2-decisions.md)).

- **One list:** permission requests from the decision hook and every other ask (a session that waits, an agent or a company approval), oldest first; an item with no recorded wait goes last. Muted sessions stay out, as on the command screen.
- **Desktop:** the list on one side (title, risk mark, who, wait) and a pane with the selected item on the other. A request is answered in the pane (Allow, or Deny with a note). Another ask says where to answer it.
- **Below `lg`** (P2-044): one card at a time with its place ("2 of 5"), Previous and Next (the arrows follow the reading direction), and Allow and Deny on 44 px targets. On a phone, see the next section.
- **Selection:** stays on its item while it waits; once it is answered, the item that took its place is selected, so the human can answer one after another (`ui/src/lib/inbox.ts`).
- **Risk:** the mark has its place but no value until the policy engine sets one (P2-021, P2-023). It says so in words; nothing is guessed.
- **Count** (P2-042): the number of what waits is next to the tab name (sidebar and phone tabs) and first in the browser tab title, for example "(3) Needs you · ZenArch". The bell opens this tab.
- **Keys** (P2-043): J or ↓ next, K or ↑ previous, A allows the selected request, D opens its deny note (Enter sends, Escape goes back). Never with Ctrl, Cmd or Alt, while typing, or under a dialog. A key press acts only on the item it was pressed on, never on the next one after an answer. They are in the shortcuts help (?).
- Right to left mirrors the two panes.

## The phone layout (phase 6, board 16/12/2026: layout A)

Below 640 px (`sm`) the same app, components and data take a phone layout (`ui/src/lib/places.ts`, `PhoneShell.tsx`, `PhoneMore.tsx`).

- **Four places** in a bar at the bottom: Needs you (opens by default), Command, Inbox, More. Counts sit on Needs you and Inbox (unread). The current place has a filled icon, a heavier word and `aria-current`. Places are addresses (`#inbox`), so the back button and links work; on a wide screen `#inbox` opens the Needs-you tab, where the inbox is.
- **More** holds every other tab of the view level, the jump box, the view level, the theme, the language, the godmode switch and "Report a problem".
- **Top bar:** the title, the link state, the + button that keeps a capture ([capture.md](capture.md)), and Stop, always in view. A tab under More has a way back.
- **Decision card:** edge to edge; Allow and Deny share the width, 56 px high, just above the bar however long the request is. A tap in the first 0.4 seconds of a new card is ignored, so a second tap on the last card never answers the next one. Deny shows the note field without opening the keyboard. "Always allow here" is not offered on a phone.
- **Keyboard:** while a text field has the focus on a touch screen, the bottom bar steps aside. Fields use 16 px text, so the page does not zoom.
- **A paired phone** (the second listener) has no routes for chats, tasks, the audit log and the policy, so those are not shown and More says where they are.
- Turned on its side, a phone is wider than 640 px and gets the layout with the tabs on top.

## The Daily Review (phase 2, board decision 5 of 15/12/2026)

A panel at the top of the cockpit at the first opening of each local day (`ui/src/components/DailyReview.tsx`, data from `GET /api/review`).

- Five short sections: what waits for you, what was done, what did not go well, your decisions, the quota. An empty section says so; a long one shows six lines and counts the rest.
- Built by the server from the journal and the audit log, with no model, for yesterday and today so far. The first view of the day is also saved as `reviews/<day>.md` in the data folder.
- The close button hides it until the next day, in this browser only. Keyboard, both languages and right to left work like the rest of the cockpit.

## Three view levels

The same data, three levels of detail. One button switches between them. The UI stores nothing of its own except the user's layout and preferences.

| Level | What it shows |
| --- | --- |
| **Central Command** (default, simple) | Command, Needs you, Sessions, Agents, Quota. Five sections at most. |
| **Operations room** (medium) | Adds the full sessions view, the sorted unified inbox and the quota in detail. |
| **Headquarters** (advanced, custom) | Every section, as panels the user can drag, reorder and save as a layout. |

- Drag, reorder and saved layouts are built in **phase 1** (part 1.9), not later.
- Drag and drop uses no library: our own small pointer-and-keyboard code (`ui/src/components/Board.tsx`), decided in #68. A panel moves by its grip (pointer capture, one pointer at a time) or by its arrow buttons; the order is saved in the browser at once and can be reset.
- Tabs by level: the seat shows Command, Needs you, Sessions, Agents, Cost and quota, and Settings; the Operations room adds Tasks, Health, and Security and audit, and its command screen adds the full sessions view and the quota in detail; Headquarters shows every section as a panel.
- Every tab can be turned off.

## Phase 1 tabs

Phase 1 is view-only. Its tabs: Command (minimal), Sessions, Agents, Cost and quota, Security and audit, Settings. The simple level shows Command, Needs you, Sessions, Agents and Quota.

## Honest cells

- Show a number only if it can change a decision today.
- Every cell is a value, a zero, "not recorded" with the reason, or an inferred value marked as inferred. Never an unmarked guess, never a placeholder that looks like data.

## Status: colour, shape and word

Status has a brand colour (decided 13/12/2026, #88, replacing "no status colours"), but the colour never travels alone: the shape and the word always come with it, so status reads without colour and with colour blindness. The colours and their contrast are in the [brand book](brand/README.md#colour).

| Status | Shape | Word |
| --- | --- | --- |
| Working | filled dot, `moss` | Working |
| Idle | hollow dot, `stone` | Idle |
| Stuck | triangle, `ochre` | Stuck |
| Done | check mark, `ai` | Done |
| Waiting for you | `torii` arc of the mark (small map badges: filled `torii` circle with a ring) | Needs you |

`torii` means one thing in the product: **the human is needed**. It is never used to colour other states. Errors are said in words, with what the human can do next.

## godmode bar

- While godmode is on, a bar in `torii` runs across the top of every screen. It shows the time left and a "Turn off" button. It cannot be hidden while godmode is on.
- godmode is `bypassPermissions` for a chosen duration, with a full log; the fixed deny list still applies.
- The bar is the one allowed exception to "torii once per view": a dangerous mode must never be forgotten. When the bar is visible, keep other `torii` use on that screen to the Needs you mark and focus rings.

## Language and direction

- On first run the UI follows the browser language; a button in Settings changes it.
- Phase 1 ships English and Arabic, with full right-to-left support for Arabic (mirrored layout, logical CSS properties such as `margin-inline-start`, numbers and code kept left-to-right).
- Repository documentation stays in English.

## Fonts

- Latin text: Inter. Arabic text: IBM Plex Sans Arabic. Code, commands, paths and agent logs: JetBrains Mono. All three are under the SIL Open Font License 1.1 (IBM Plex: checked 11/12/2026).
- The font files are **bundled in the ZenArch package**, subset where possible, and served from `127.0.0.1`. Never loaded from Google Fonts or any other CDN.
- Each font has an entry in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) with the size of each bundled subset file; the build writes the OFL texts to `licenses/fonts.txt`.

## Theme

The theme follows the operating system (light or dark), with a manual switch in Settings. Both themes use the brand tokens; there is no third theme.

## Icons

[Lucide](https://lucide.dev) (ISC license), the default set of shadcn-style components. Imported icon by icon so only the icons used are shipped. An icon never carries meaning alone: it sits next to a word or has an accessible label.

## Accessibility

- Text contrast follows the brand book (WCAG 2, 4.5:1 for body text). Small text is never set in `torii` on light themes.
- Focus is a solid 2 px `torii` ring on every interactive element.
- Everything works with the keyboard. Status and Needs you changes are announced to screen readers through a polite live region.

## Motion

- Little motion, and only where it answers the human: a panel glides to its new place when the layout changes (transform only, 220 ms, `cubic-bezier(0.23, 1, 0.32, 1)`), buttons scale to 0.97 while pressed, and hover changes colour only.
- On the command map only, two quiet loops show life: working marks breathe (3.2 s) and needs-you rings pulse (2.4 s). Drawers and the jump box slide in (220 ms). Keyboard actions are not animated.
- With `prefers-reduced-motion: reduce`, the glide, the loops and the slides are all off.

## Still open

- Texts that come from the server (a blocker such as "repeated tool failures", a quota reason, an agent's error) stay in English in the Arabic UI until the server sends codes instead of sentences `[TO VERIFY]`.

## Stop button

- A "Stop everything" button sits in the top bar on every tab and level, phone width included. One confirm (focus goes to it and returns after), then a "Stopped" state: a square shape and the word, with a Resume button. Resume needs the human and says so to the server (`confirm: true`).
- The state is the server's. It comes with the live stream (a `state` event: at connect, the moment it changes, and with each ping), so a stop by another page, a phone, the command line or an agent shows at once on every open page. The page does not poll for it. "Stopped" shows only after the server says so; a failed request says it failed and changes nothing.
- Only the open stream can say "not stopped". Without it the button says "state not known" (on a phone: "not known") and still works. The tries of the connection, and on a waiting page one read every 30 s, can then only add "Stopped".

## Mode switch

- Next to the stop button in the top bar: "Godmode: on", "Godmode: off" or "Godmode: off (stopped)", with a shield shape and the word. It is one switch with the chat's permission mode (board 18/12/2026): "on" only when the chat under the box is in Bypass permissions and the server allows godmode (the same `state` event); "allowed" alone reads "off". "Turn on" does exactly what picking Bypass permissions under the box does (one warning, the same server call, the chat moves to Bypass); "Turn off" moves the chat back to the default mode and turns godmode off. While the chat is in Bypass a red "Godmode" mark stays next to the model choice, even with "More" closed. The first read of the page never moves the chat to Bypass, because godmode is allowed by default. With no live stream it says "not known" and offers no change; a phone is never told the mode. It is not a mode for everything: it allows the godmode rules only for sessions you started in bypass permissions; all others follow the normal rules (the title line says so). The engine is in [policy.md](policy.md).
- Turning godmode on asks one confirm that says what still asks (spending, permission and hook changes, autonomy changes) and what is always refused (the fixed deny list). Turn off is one click. Both are `POST /api/policy` with `confirm: true`, human source, audited as `policy.change`.
- While everything is stopped the switch says "off (stopped)" and cannot change; after a resume godmode is off until you turn it on.
- A failed request says so and the word stays as the server last said it. Nothing is shown in the first moment of the page.

## The Health page (phase 6)
- It shows the object of `GET /api/health`, which also comes with the live stream (design: [P6-090](design/P6-090-self-repair.md), part 4). The words for the codes are in `ui/src/lib/i18n-repair.ts`; a code without a word is shown as it is.
- **Order:** what waits for you, the faults ZenArch cannot repair, a fault that keeps coming back, the parts (what is wrong first), the last repairs, what was asked of a lead, what ZenArch learned, the repairs of the community, and the setting for repairs outside ZenArch.
- A repair that waits says what will happen and its level before **Repair** and **Not now**. A repair by itself is one line; its tries, steps, and the state before and after open below it.
- What lets more happen later asks first in a dialog that says what it allows: let one repair run alone, turn on the repairs of the community, repair outside ZenArch while godmode is allowed. Taking it back is one click.
- **The sign:** a short link under the title in the top bar, only when a part is weak or broken, or a repair waits. Nothing is shown while all is well.
- **A fault ZenArch cannot repair** shows the whole text that would leave, the choice of the lead session, **Send to the lead** and **Not now** (quiet for a day). When nothing can be sent it says why and has no Send button: no marked lead (with a link to the Sessions tab, where you mark one), none connected, all of them busy, or everything stopped. When a rule must let the session report first, it says so with the link to [autonomy.md](autonomy.md).
- What a lead wrote is shown as the text of an agent. A repair it proposed waits like every other one, and **Forget** takes it away after a confirm.
- **It keeps coming back:** the same fault three times. A calm line with **Seen**; it has no sign in the top bar.
- On the PC only. The phone layout and a paired phone never show it, and the live stream never sends it to a phone.

### Help develop ZenArch
- A place in Settings, on the PC only: what is shared and what never is, the three choices (ask me each time, always share, never), and what was sent with its link. The words are in `ui/src/lib/i18n-share.ts`.
- **Always share** asks first. The dialog says that each repair becomes public under your GitHub name, the limit a week, and how to turn it off. Why nothing is sent by itself now (no GitHub tool, not signed in, the limit, a rule) is written under the choice.
- **One card at most**, here and nowhere else. It shows the exact file, and the title and the reason can be changed; the file on the card follows them. **Share now** opens the filled-in page on GitHub, where the last button is yours. **Not now** and **Never** take the card away. A file that is too long for an address gets a Copy button and the steps.
- The Health page has one quiet line that leads here, only while a repair is offered or a sending was not looked at yet.

## Connection
- The header of both layouts says the state in one word with its shape: Connecting, Live, Lost, Repairing, Restored, Needs you, Signed out, Stopped. The place keeps one width, so nothing in the bar moves.
- While there is no connection, a card under the header says it in a sentence: "Connection lost, try 2 of 3", then "ZenArch is repairing itself", then what you can do. **Retry** tries at once and shows "Trying..." for at least half a second. The card lies over the page and pushes nothing.
- The page waits 1, 2 and 4 s between its tries, then 5 s, each up to a third longer. After 60 s with no answer it says "Needs you" and goes on trying. Coming back to the page, waking the PC and the browser's `online` event try at once.
- When the connection is back, the card says so with the cause for six seconds, or "not known".
- A phone keeps three pages live. When a fourth opens, the oldest one says "This page waits" and that another page of this phone is live: calm, with the empty circle, not a fault, and with no tries. It goes on when you look at it, or with **Retry**.
- `zenarch stop` and Ctrl+C send the event `bye` first, so the page says "ZenArch was stopped" at once, with how to start it, and not "Connection lost". It goes on trying every 5 s. An update, a crash and a freeze send no `bye`. On Windows a server without its guardian is ended at once and cannot say it: the page then takes it for a lost connection.
- A refused sign-in is not a lost connection: the tries stop, and the bar says how to sign in.
- Every other connection that shows a state uses the same words and the same Retry: an orchestrator that does not answer, a connected tool that is quiet, the local model after a test. Retry asks an orchestrator or the local model again. A connected tool reports by itself, so there Retry only looks again, and the page says so.
- A screen reader hears each change of state once, not each try. The states are a pure machine in `ui/src/lib/link.ts`; `ui/src/lib/reconnect.ts` drives the stream.
