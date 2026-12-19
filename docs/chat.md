# Cockpit chat with Claude

Talk to Claude from the ZenArch cockpit. You type in the chat box; Claude answers above it. **No terminal opens.** No Claude Code? You can also chat with a model behind your own local OpenAI-compatible gateway: see [local-model.md](local-model.md).

## Claude with no terminal (the default, board amendment of 18/12/2026)
Claude Code channels are switched off server-side for some accounts ("Channels are not currently available", Claude Code 2.1.348 on Windows), and a person who is not technical leaves at the first error. So the cockpit chat runs **your own installed, unmodified `claude` binary** in its official headless mode (`claude -p`, https://code.claude.com/docs/en/headless), signed in with **your own login**. AGENTS.md rule 4 carries the amendment and Anthropic's wording (https://code.claude.com/docs/en/legal-and-compliance).

**What runs.** One `claude -p` process per message (`src/core/claude-headless.ts`, `src/core/claude-run.ts`, route `src/server/claude-chat-route.ts`):
- the `claude` on your PATH (or in `~/.local/bin`); on Windows a `.cmd` shim is never run through a shell: the npm package's own `claude.exe` next to it is used, else the cockpit says Claude Code is not installed;
- an argument list with no shell, `windowsHide`, in the last folder you used for a chat (else your home folder);
- `--output-format stream-json --verbose --include-partial-messages`: the reply streams into the chat box word by word, the same way as the local model;
- **What Claude is doing now** (P6-163, `src/core/claude-activity.ts`): the same lines also give `{ "activity": ... }` lines in the chat stream: `thinking`, `writing`, `helper`, or `tool` with the tool name and one short word of what it works on (the last part of a file path, the host of an address, a pattern; never a command). A new one goes out when it changes, and the same one again at most every 5 seconds while Claude prints anything, as a sign of life. The chat shows one short line under the moving mark ("Claude is reading index.ts", "Claude is running a command"; while it thinks, a few of our own lines take turns). "No answer after a minute" shows only when nothing at all came for a minute; during a long tool it says the task is long instead. The word is shown on this PC's page only, never logged or stored;
- `--resume <session id>`: the next message of the same chat thread goes on with the same Claude conversation. The id Claude returned is kept per thread in `control/claude-headless.json`;
- `--append-system-prompt`: a short note that the person reads the cockpit and sees no terminal, and to answer in the language of the message;
- an environment without `CLAUDECODE`, `CLAUDE_CODE_*` (except `CLAUDE_CODE_GIT_BASH_PATH`) and `ANTHROPIC_*`, so the run uses your own sign-in and never a key, a token or a base URL.

**What ZenArch never does.** It never reads, stores or forwards your credentials or tokens; it never signs in for you (sign-in completes in Claude Code, through Anthropic's own flow); it never sets `ANTHROPIC_BASE_URL`, never rotates accounts, and never uses the Agent SDK packages. It runs one reply at a time in each chat thread, at the pace you type: ordinary individual use. A weak PC gets few processes: at most two chat replies at once (in two threads), one plan and one connect check, each with its own slot, so a plan or the check never waits on the chat. A message sent to a thread while its reply runs is answered `409` with the code `claude-busy`: it is not stored and raises no problem, and the page sends it when the reply ends.

**Permissions with no terminal.** A headless run cannot ask in a terminal. Each run starts `zenarch mcp --permission` as its `--permission-prompt-tool` (`mcp__zenarch_permission__zenarch_permission`, with `--strict-mcp-config`, so the project's own MCP servers do not load in a cockpit chat). The same config starts ZenArch's own read-only server (`zenarch mcp`, server name `zenarch`: `zenarch_health`, `zenarch_situation_report` and the other read tools), allowed with `--allowedTools mcp__zenarch` so a read makes no card. Each request takes the road of the decision hook ([decisions.md](decisions.md)): the policy engine first (your remembered approvals, autonomy rules, trusted folders and godmode allow; the fixed and personal deny lists refuse), else a **decision card** in Needs you, shown also inside the chat at the waiting spot while the reply runs (P6-163: the same card, the same answer call and rules, with a small link to Needs you), and only an answer signed by the server counts. Unlike the hook there is no prompt to fall back to: no answer within two minutes, an unsigned answer or a card that ended is a **deny**, and Claude is told why. A question form (`AskUserQuestion`) is refused with a note to ask in the reply text. The decision hook stands aside in these runs (`ZENARCH_DECIDE_WAIT_MS=0`), so one request makes one card. The mode under the box is passed as `--permission-mode` (manual, accept edits, plan, auto); Bypass permissions keeps the godmode rule of 14/12/2026 (a warning first) and each message is audited with its mode. Godmode is one switch (board 18/12/2026): picking Bypass permissions turns on godmode in the top bar, leaving it turns godmode off, and the top bar moves the chat's mode the same way. A bypass run with godmode off would get the normal rules, so its few remaining requests would still make cards. In godmode the permission tool asks only for money and for changes to permissions, hooks or autonomy (and a plan); the fixed deny list still refuses.

**Records (rule 14).** Each run is a `claude.run` signal (start and end: purpose, thread, mode, code; never text or a path) on the event bus, in the audit log and in the journal. Each message adds `chat.claude.send` and `chat.claude.reply` audit lines (ids, lengths and codes, never the text). The messages themselves are in the same thread files as the local model's chat.

**Connect screen.** The Claude tile is green ("ready, no terminal") only after a check answered. When Claude Code is installed, **Start** runs that one check: a short hello from Claude, then ZenArch's own check line, in a new chat thread, and Claude becomes the assistant (`POST /api/chat/claude/check`). It runs at connect only, never on a timer that spends your plan. The health part `model` counts Claude as able to answer after the check or a reply answered, and not after a sign-in, install or limit fault.

**Plans.** With Claude as the assistant, a plan is one headless run with no tool (`--tools ""`), one turn and no session kept ([plans.md](plans.md)).

**Errors, one button each.** They show inside the chat they belong to: ZEN-CLAUDE-03, 04 and 05 are no notice on every page (they stay in the problem list of the Health page). The code and Claude's own words are under **Details**.

| Code | Meaning | Button |
|---|---|---|
| ZEN-CLAUDE-01 | Claude Code is not installed | how to set up Claude |
| ZEN-CLAUDE-02 | not signed in (read from Claude's own result, "Not logged in", never from a credential file) | how to set up Claude |
| ZEN-CLAUDE-03 | your plan is used up for now ("You've hit your ... limit") | "Try again at HH:MM" when Claude's words give the reset time ("resets 3:45pm"; a named time zone other than this PC's gives no time), waiting until then; else Try again |
| ZEN-CLAUDE-04 | the run failed for another reason; Details show Claude's own words | Try again |
| ZEN-CLAUDE-05 | Claude printed nothing for 5 minutes (any line counts, a subagent's too; the clock stands still while a permission card of the run is open), or worked past the ceiling of 60 minutes: the process tree was ended | Try again |

**Stop** ends the run's whole process tree (`taskkill /T` on Windows). **Cut-off replies** (P6-163): when Stop, the silence limit or a crash ends a run, the words that arrived are kept in the thread, marked as cut off (`cut: true` on the message), so a reload keeps them. Under the last one the chat says "Claude stopped here" and offers **Continue**, which sends a short "continue" message in the same thread; the run resumes the same Claude session (`--resume`). A message the server received never shows "Not sent": only a message that never reached the server keeps Retry and Edit in its bubble. **Try again** after a failed reply runs the same message again (`again: true`), with no copy in the thread. One button at most.

**Limits and [TO VERIFY].** The input fields of the permission tool (`tool_name`, `input`, `tool_use_id`) are not listed on a doc page; `tool_input` is read too. Whether a run that resumes a session made in another folder keeps its context is as the docs say (the id is searched in every project). Tried for real once, 18/12/2026, Claude Code 2.1.348 on Windows 11: "reply with the single word PONG" answered "PONG" in about 13 s through `POST /api/chat/claude`. Permission cards in a real run, macOS and Linux are not tried yet.

## Advanced: Claude Code channels
The default chat above needs none of this. When channels are available for your account, a live channel session picked in **Chats** still answers through the channel, as below (a research preview: https://code.claude.com/docs/en/channels and https://code.claude.com/docs/en/channels-reference). The interactive session is your own Claude Code.

## Stop, errors and buttons (P6-136)
While a local reply streams, **Stop** replaces Send and keeps the text so far. An error is one plain sentence with one button that fixes it, and the raw text is behind **Details**. A model may suggest one button under its reply (open a page, check, repair, restart, connect Claude Code); restart and repair ask for one confirmation. When the gateway stops and another saved one answers, one card in the chat asks "Go on with Y?". Under the box only the model choice is visible; **More** opens the project, mode, branch and usage. All the codes and what each button does are in [local-model.md](local-model.md).

## After a connect (P6-134)
The first local chat of a gateway starts with two messages: the model's greeting, then the ZenArch check. The check is a card drawn from the message ZenArch wrote itself (`from: "zenarch"`, `data.rows`): it carries the mark and the words "ZenArch check", and its rows are in the language of the screen. A model cannot sign one. While Claude Code is off, the sensors row says "optional". Three starter questions show under the last message while the thread has no message of yours; pressing one sends it as your message.

## Requirements (advanced: when channels are available)
The default chat needs only Claude Code installed and signed in. The channel path needs:
- Claude Code with channels (tested on 2.1.346, Windows 11, 13/12/2026).
- The ZenArch MCP server registered in Claude Code, for example `claude mcp add zenarch -s user -- node <repo>/src/cli/zenarch.ts mcp`. `zenarch setup` does not register it [TO VERIFY for later versions].
- Team and Enterprise organizations must enable channels first.
- A terminal session. The flag works only in an interactive session. Desktop app sessions stay read only, and the cockpit says why.
- `zenarch serve` (or `zenarch demo`) running, to use the cockpit.

## First screen: choose your assistant
On first entry, before anything else, the cockpit asks which assistant you work with: **Claude** (headless, above; channels only as the advanced mode) or a **local model gateway** (endpoint, key, Test connection, model; see [local-model.md](local-model.md)). It asks whenever no choice is saved yet in `assistant.json`, even when the home already has sessions. Change it later in Settings or with the assistant switch in the chat bar.

## New chat from the cockpit
The chat bar has **New chat** next to the **Chats** picker. The default headless chat needs no New chat: just type. With Claude Code, New chat opens the terminal dialog below, the advanced path for when channels are available.
- **Local model:** New chat starts a new conversation thread. Chats lists your earlier threads.
- **Claude Code, advanced (when channels are available):** New chat opens a dialog. Pick the working folder (the last one you used is the default; **Choose folder...** opens your system's folder dialog, so the browser never sends a path), then **Open terminal**. ZenArch opens a visible terminal in that folder running your own interactive `claude --dangerously-load-development-channels server:zenarch` with `ZENARCH_CHAT=1`: Windows Terminal if present, else PowerShell on Windows; Terminal on macOS; `x-terminal-emulator` (or gnome-terminal, konsole, xterm) on Linux. With no terminal found, the dialog shows the command to copy. Accept the development-channels warning in the terminal: the window is always in front, never minimized, and the cockpit says so. With the ZenArch channel plugin installed the line is `claude --dangerously-load-development-channels plugin:zenarch@zenarch-local`. It is `claude --channels plugin:zenarch@zenarch-local` only when the managed settings allow-list names the plugin and the installed plugin files match this ZenArch; otherwise the plain `--channels` flag would start Claude Code with no channel, because during the research preview it accepts only plugins on Anthropic's allowlist (https://code.claude.com/docs/en/channels, "Research preview", read 18/12/2026). Whether a personal Max account honors the managed allow-list is [TO VERIFY]. The cockpit waits for the new session to be "chat ready" and selects it.
- The launch is `POST /api/chat/launch` (folder index only), the folder dialog is `POST /api/chat/pick-folder`: start token, loopback Host and same-origin Origin checked, at most one launch per 5 s, each one audited (`chat.launch`, `chat.pick-folder`, no path). This launch starts an interactive session in a terminal; the headless runs above are separate. The permission mode picked under the box is passed as `--permission-mode` (allow-listed); Bypass permissions (godmode, board amendment 14/12/2026) is offered only after a warning and audited. Folders you picked are kept in `launch.json` in the ZenArch home (at most 8).

## What "chat ready" means (advanced: when channels are available, 18/12/2026)
A link file only says that the `zenarch mcp` process of the session runs. Claude Code can run it and still not register the channel (the warning not accepted, a channel it refuses, a stale plugin), and then a message sits in the inbox for ever. So ZenArch proves the channel with a round trip (`src/core/chat-ready.ts`): one hidden check message goes into the inbox, and the session is **ready** only when the outbox holds the answer (`zenarch_reply` with the token). The check and its answer are hidden from the chat log. State comes from these files only, never from screen text (rule 13):

| State | Meaning | What the cockpit says |
|---|---|---|
| `starting` / `checking` | linked, the check is out (first minute) | "Claude is still starting in its terminal window. Accept the warning there." |
| `no-answer` | no check answered after a minute; a new check goes every 30 s, ten at most | the likely causes and **Open a new chat** |
| `ready` | a check came back | green; "Connect a model" hides |
| `busy` | ready before, but a message of yours waited a minute | "Claude is busy with another task" |
| `off` | no live link | "This session has ended" and **Open a new chat** |

`GET /api/chat` carries `states` (and `state` for one session); `POST /api/chat/recheck` (a session id) sends one more check. The top bar says "Claude, no chat answering yet" (ochre) until one session is ready.

## Start a chat-ready session by hand (advanced: when channels are available)
PowerShell:
```
$env:ZENARCH_CHAT = '1'; claude --dangerously-load-development-channels server:zenarch
```
bash:
```
ZENARCH_CHAT=1 claude --dangerously-load-development-channels server:zenarch
```
Claude Code shows "WARNING: Loading development channels". Choose "I am using this for local development". The flag has that name because ZenArch is not on the approved channel list; ZenArch is local code that you run yourself.

## How to chat
1. Open the cockpit and the chat panel (Ctrl or Cmd with a full stop). With Claude as the assistant, just type: no session to pick, no terminal.
2. Type in the chat box and press Enter.
3. Claude's reply streams above the box. Advanced (when channels are available): press **New chat** for a terminal session, or pick a session with the "chat ready" tag in **Chats**; a test reply came back in about 12 s.

## Permissions (advanced: channel sessions)
In the default permission mode, Claude Code asks before each `zenarch_reply` call. `zenarch setup --yes` adds the allow rule `mcp__zenarch__zenarch_reply` to `permissions.allow` in your Claude Code user settings, so replies need no prompt. It adds only that one tool: no wildcard and no other ZenArch tool. `zenarch setup` without `--yes` shows the change first, and `zenarch setup --remove --yes` takes the rule out again.

In a channel session, permission requests reach the cockpit through the decision hook ([decisions.md](decisions.md)); with no terminal, headless Claude uses the permission tool above.

## What is stored where
Under the data home (`~/.zenarch` or `ZENARCH_HOME`), one folder per session: `chat/<sessionId>/`.

| File | Holds | Written by |
|---|---|---|
| `link.json` | Process id, folder, start time. Exists while the session runs. | the MCP process |
| `inbox.jsonl` | Your messages (board to Claude) | the server |
| `outbox.jsonl` | Claude's replies (Claude to board) | the MCP process |

The audit log gets one `chat.send` entry per message you send: message id and length, never the text. See [PRIVACY.md](../PRIVACY.md).

## Attachments
You can attach files to a message (`POST /api/chat/upload`, then send the upload ids as `files` with the message).
- Up to 5 files per message, 10 MiB each.
- Types: images (png, jpg, jpeg, gif, webp; checked by their first bytes), text and code (txt, md, json, csv, yaml, xml, html, css, js, ts, py, rs, go, java, c, cpp, sh, sql, toml and similar; must be UTF-8), and pdf. Anything else is refused with 415.
- Files are kept in `<home>/chat-uploads/<session>/` (owner-only) until you clear them (`POST /api/chat/uploads/clear`) or delete the folder.
- A Claude session gets the local path of each file in the message and reads it with its own file tools.
- The local model gets text files inline (16000 characters each, 24000 for the message). Images go only if Settings, Local model, "Model accepts images" is on. PDF files are refused: use a Claude session.

In the cockpit, press the paperclip, drop files on the chat box, or paste an image into it. Each file uploads at once and shows a chip with its size and state; the x removes it. Images up to 2 MiB get a small preview. With only files and no text, the message is "(see attached files)". On the local model, images need Settings, Local model, "Model accepts images"; the box says so and holds the send until you turn it on or remove the image. Settings has "Clear uploads" (click twice) to delete every upload.

## Dictation
Settings, "Voice dictation" (off by default) adds a microphone button to the message box. It uses the speech service of your browser (Web Speech API): in Chrome and Edge your voice goes to the browser maker's servers to become text. ZenArch only receives the text you send and never the audio. The language follows the screen (Arabic: ar-DZ, English: en-US). It stops when you send, press Esc, or leave the page. Browsers without speech recognition show no button.

## Limits
- Plain text, 1 to 4000 characters per message. The request body is at most 16 KiB.
- Only a live session can receive messages. A session that ended has no `link.json`.
- Messages sent before a session started are not replayed to it.
- Old messages stay in the chat files. Delete `<home>/chat/<sessionId>/` to remove them.
- Replies go through the `zenarch_reply` tool. See [mcp.md](mcp.md), "Channel mode".

## Quiet start with the channel plugin (advanced: when channels are available; P1-047, P1-071)

A new chat loads the plugin (instead of a hand-registered server) when all of these hold (checked at each launch by `src/adapters/claude-code/channel-plugin.ts`, read only):

- The plugin `zenarch@zenarch-local` is installed and not disabled in Claude Code (a local marketplace whose `.mcp.json` runs `zenarch mcp`).
- No hand-registered MCP server named `zenarch` (user or project scope): Claude Code then suppresses the plugin's server as a duplicate (seen in a debug log, 14/12/2026). Remove it with `claude mcp remove zenarch -s user`.

It starts with `--channels` only when also the managed settings allow its channel (`channelsEnabled: true` and `{ "marketplace": "zenarch-local", "plugin": "zenarch" }` in `allowedChannelPlugins`; `managed-settings.json` in `C:\Program Files\ClaudeCode\` on Windows, `/Library/Application Support/ClaudeCode/` on macOS, `/etc/claude-code/` on Linux; writing it needs an administrator once) and the installed plugin files match. In every other case it uses the development flag and the person accepts the warning in the terminal. No launch is ever minimized (18/12/2026).

**The plugin follows the running install (18/12/2026).** Before each launch ZenArch compares the files of the local marketplace and the copy Claude Code keeps of the plugin (`installPath` in `~/.claude/plugins/installed_plugins.json`) with what the running ZenArch would write, and rewrites the ones that differ, so the plugin's `.mcp.json` runs the entry of the code that runs now (the `dist` CLI of the npm package, or the `src` file of a repository run). It writes only those files, never creates the installed folder, runs no `claude` command, and audits the write as `chat.plugin-sync` (file names only). [TO VERIFY: that Claude Code reads the cached copy again at the next start; if not, run `zenarch channel --yes` once.]

Under the plugin the reply tool is `mcp__plugin_zenarch_zenarch__zenarch_reply`; `zenarch setup --yes` allows it. Tried on Windows 11 with Claude Code 2.1.346 (14/12/2026); macOS and Linux not tried yet [TO VERIFY]. `zenarch channel --yes` installs the plugin (a local marketplace in `<home>/claude-marketplace` whose server runs `zenarch mcp`) and removes a hand-registered user `zenarch` server after a backup of `~/.claude.json`; it shows the plan first without `--yes`. It then merges `channelsEnabled: true` and the `zenarch-local` entry into the managed settings file with one administrator prompt (UAC on Windows, sudo elsewhere), after a backup made by the same elevated command; an unreadable file, a non-list allow-list or `channelsEnabled: false` set by an administrator is left alone. The installers run `zenarch channel --yes` when Claude Code is installed.

## Connect Claude Code from the cockpit (P1-102 to P1-105)
`zenarch setup` can also be done from Settings, in one click, after you see the change.
- `GET /api/connect-claude` shows the plan: the changes in plain words, the settings file they touch (shown only in the local cockpit), and a plan id (the SHA-256 of the file text now and the text planned). It writes nothing. A settings file that cannot be read or is not a JSON object gives the state `unreadable` with a reason that never quotes the file.
- `POST /api/connect-claude` with `{ plan }` writes only that plan. The server reads the file again and builds the plan again: another id gives 409 and the new plan, and nothing is written. It makes a backup `settings.json.zenarch-backup-<stamp>` first (the answer gives its name, not its folder) and writes the audit line `claude.connect` (the list of changes, no path, no content) before the file changes.
- **Undo.** After a connect, the `undo` part of the GET answer says whether the backup can be put back, and carries an id. `POST /api/connect-claude/undo` with `{ plan: <that id> }` restores the backup byte for byte, only while the settings file is still exactly what ZenArch wrote. If the file changed since, or the backup is gone or changed, the answer is 409 and nothing is written. When there was no settings file before, the undo removes the file under the same condition. The audit line is `claude.connect-undo` (no path, no content), written before the change.
- ZenArch keeps only hashes, the backup's base name and whether a file existed in `control/claude-connect.json` of its own home, never the settings text. The browser never sends a path or a backup name.
- Both writes are the actions `claude.connect` and `claude.connect-undo` of the human source, level L2: they pass the same checks as other human writes (start token, same origin, JSON), they are refused while ZenArch is halted, and they are not reachable from the phone listener or from an agent.
- The administrator step (the managed settings for the channel plugin) is not done here: run `zenarch channel --yes` in a terminal.

## Troubleshooting (advanced: channel sessions)
- **No "chat ready" tag.** Check that `ZENARCH_CHAT=1` was set in the shell that started `claude`, and that the flag was used. In the session, run `/mcp` and check that `zenarch` is connected. Check that the cockpit and the session use the same data home.
- **Message sent, no answer.** The session may be busy. Messages queue until Claude can take them.
- **Claude answered in the terminal, not in the cockpit.** Tell it to answer with `zenarch_reply`, using the `chat_id` of the channel message.
- **The dialog about development channels does not appear or the flag is refused.** Your Claude Code may be too old, or your organization has not enabled channels [TO VERIFY].

## Working folder
The chat header shows the folder the session works in (its `cwd`, from `link.json`) while the session runs. "Open folder" asks the server (`POST /api/chat/open-folder` with the session id) to open it in your file manager: `explorer` on Windows, `open` on macOS, `xdg-open` on Linux, run without a shell. The route takes a session id, never a path, so it opens only the folder of a live session. Each open adds a `chat.open-folder` entry to the audit log (session id only, no path).

## Waiting (P6-146)
Every wait has one face: the ZenArch mark, with the arc sweeping over the three dots. It replaces the bouncing dots (from send to the first word), the spinners (send button, upload chip, Retry) and the plain "loading" lines of the first load, of each tab's first read and of the Settings cards.
- **When.** Nothing for the first 300 ms, so a quick answer never flashes. Then the mark, with words for a screen reader (`role="status"`). After 10 seconds a line says what it waits for. After a minute the sweep stops and the line says there is no answer: it never turns for ever.
- **How.** CSS only, on `transform` and `opacity`: a wedge of torii light turns behind a still mask of the arc, so no stroke is animated. With reduced motion the arc stays and the three dots change in turn. Sizes 16 to 96 px.
- **In the terminal.** `src/cli/waiting.ts` draws one line, redrawn in place, in `zenarch` (start), `stop`, `update` (the registry check) and `backup`. Only on a real terminal with colour: a pipe, CI, `NO_COLOR`, `TERM=dumb` and `--no-wait` get no redraw, only the command's own lines. The cursor is shown again at the end, on error and on Ctrl+C. `zenarch update --yes` leaves npm's own output alone while it installs.

## The chat in three sizes (P6-135)
The chat is above every tab, not only Command, and the sticky box at the bottom of Command is gone. It is mounted once for the whole cockpit (`ChatDock`), so a change of tab or of size keeps the conversation, the draft, the attachments and a reply that is still running.
- **Sizes.** `min`: a round button at the end of the screen with the mark, a dot for the state (a chat is open, one can be started, or nothing is connected) and a count of replies that came while it was folded. `side`: a panel beside the page; from 900 px wide the page makes room and is never covered, below that it is a drawer over a dimmed page (P6-163): it stays folded at the first load and after a change of page, and a tap on the dimmed page or Escape folds it, so it never covers a button of the page; the saved size stays `side` for a wide window. `full`: the whole page.
- **First time.** `side` when a local model is on or a Claude chat is live, else `min`. After that the size you chose is kept in the browser (`chat` in the preferences).
- **Keys.** Ctrl or Cmd with a full stop opens the chat at the side or folds it; Escape in the full page goes back to the side. A change from the keyboard has no animation. Focus goes to the box on open and back to the button on close.
- **Motion.** Open and fold move only opacity and transform. The jump between side and full is not animated. With reduced motion only opacity changes.
- **Log.** It fills the panel and scrolls inside it; "jump to the latest" stays. In the full page it keeps a reading width.
- **Phone.** The same three sizes, as a sheet above the bottom bar (the full size covers it). A paired phone has no chat, as before: nothing about permissions changes.
- Target, chats, project menu, mode, model picker, attachments, voice, the usage line and New chat all work as in the old bar.
