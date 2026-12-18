# Chat with a local model gateway

ZenArch can chat with a model through an OpenAI-compatible gateway that **you** run on your own computer. This lets you try the cockpit with free or local models, without a Claude subscription. Board amendment of 13/12/2026 to AGENTS.md rule 4 (issue #132).

Examples of such gateways, none of them official or endorsed: FreeLLMAPI, OmniRoute, Ollama, LM Studio.

## The limits
- **Loopback only.** The endpoint must be `127.0.0.1`, `::1` or `localhost`. Any other host is refused, and redirects are refused.
- **Off by default.** Nothing is sent to the gateway until you turn the local model on.
- **Your key stays home.** If your gateway needs a key, ZenArch keeps it in a key file of its own in the ZenArch home folder (see Files), alone, owner-only on POSIX (`0600`; on Windows see [PRIVACY.md](../PRIVACY.md)). It is never logged, never written to the journal or the audit log, and never sent back to the browser: the page only learns whether a key is saved.
- **The browser never talks to the gateway.** The page talks to ZenArch on `127.0.0.1:3700`; the ZenArch server calls the gateway. The page's Content Security Policy is unchanged.
- **Claude Code is untouched.** ZenArch never changes Claude Code's settings or `ANTHROPIC_BASE_URL`, and never rotates accounts.

## Files
- `assistant.json`: your first-run choice (Claude Code session or local model), the saved gateways (id, name, endpoint, images), the active gateway, its model and the on/off switch. No secret.
- `local-model.key`: the key of the first gateway (id `default`, the one set up before several gateways existed), if you saved one.
- `local-model.<id>.key`: the key of each other saved gateway. Removing a gateway deletes its key file.

## Use it
1. Start your gateway. You do not need its address.
2. Run `zenarch` and open the start URL it prints. The **connect screen** is the first page until a model is connected (P6-134, see below).
3. ZenArch looks for gateways by itself. The best one found is already chosen, with one big button, for example **Start with OmniRoute**. Press it.
4. If the gateway wants a key, one field appears: pasting starts the connection at once, typing needs Enter or the button. A link opens the gateway's own page in a new tab, where you copy the key.
5. The steps show as they really happen. Then the cockpit opens with the chat at the side: a greeting, the ZenArch check, and three starter questions.
6. Type in the chat box. The reply streams in as it arrives (`POST /v1/chat/completions` with `stream: true`; a gateway that ignores streaming still works).

Later, the connect screen opens from the status pill in the top bar ("OmniRoute, connected", or "Connect a model"), from **Settings**, and from the first-run card on the Command page. **Look around first, without a model** leaves it and does not come back by itself.

The old way still works for a rare case: in **Settings**, the local model card takes an address, a key and a model by hand, with **Test connection**.

## The connect screen (P6-134)
- **Tiles.** Claude and ChatGPT on top (ChatGPT is grey and says "soon"), then one wide card, "A model on your computer", with OmniRoute, FreeLLMAPI and Ollama. Each has a dot and a word: ready (green), needs a key (ochre), error (red), not found (hollow grey). FreeLLMAPI has two known ports and one tile: the best state wins. LM Studio and other saved gateways appear only when found or saved. Each tile shows the product's icon (the files and their sources are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)); the letter is the fallback. The three dots of the big mark take the state of the three gateways.
- **The choice.** A saved gateway that answers, then one that is ready, then Claude Code if it is connected, then one that needs a key, then one with an error. Nothing found: Ollama is suggested, with a link to its site.
- **The key.** It is sent once in the body of one request and is never kept in the page. The field also shows when the hello step fails with `key-refused` and no key was sent, because some gateways list their models freely but want a key to chat.
- **A failure** is one plain sentence for its code and one button that fixes it; other ways stay folded. **Another address** is folded at the bottom, for the rare case.
- **Claude Code** uses the same plan, backup and undo as the Settings card.
- **After success** the chat shows the greeting and then the check, a card drawn from the message ZenArch wrote itself (`from: "zenarch"`, `data.rows`), with the mark and the words "ZenArch check", in the language of the screen. While Claude Code is off the sensors row says "optional" and is not a fault. Three starter questions appear while you have said nothing in the thread: what is ZenArch, connect Claude Code (or what needs me, if it is connected), add my first task.
- **Keyboard.** Enter presses the big button, and a polite status line says each result.

## Installed but off, and the key from the app (board trial 18/12/2026)
- **Installed, off.** `POST /api/assistant/detect` also answers `installs: [{ kind, app, folder?, keyFile? }]`, found by existence only (`src/core/gateway-install.ts`, one table with the source of each place): `app` is true when the program file of the desktop app is where its installer puts it, `folder` is the label of its data folder (`%APPDATA%\omniroute`, never the user name), `keyFile` is true when a key file ZenArch may read is there. A tile that is off but installed says "installed, off" and the dot stays hollow: the dot never says "ready" for a gateway that does not answer. Places known today: OmniRoute (`%LOCALAPPDATA%\Programs\OmniRoute\OmniRoute.exe`, `%APPDATA%\omniroute`) and FreeLLMAPI (`%LOCALAPPDATA%\Programs\freellmapi-desktop\FreeLLMAPI.exe`, `%APPDATA%\FreeLLMAPI`), both seen on one PC [TO VERIFY for other versions]. With only the data folder, the tile shows the folder and "open the app yourself".
- **Start it.** `POST /api/gateways/start { kind }` (a write, not on the phone) goes through `requestAction` as `app.start`, source human, level L2: the policy engine decides and the audit log gets `action.allow` with the kind only, never a path. The program path is never in the request; the kind picks a row of the table, the file must exist, and it starts with no shell, no arguments, detached, without ZenArch's own environment variables. The route then waits up to 45 s for the gateway's port. Answers: `{ up: true, started }`, `{ up: false, started: true }` (started, not answering yet) or 502 `ZEN-CONN-05`. An agent can never press this button: the action asks, and only the human's own click is the answer.
- **Use the key from FreeLLMAPI.** `POST /api/assistant/connect` takes `keyFrom: "freellmapi"` instead of `key`. The server opens `%APPDATA%\FreeLLMAPI\freeapi.db` read only (`node:sqlite`, `readOnly: true`), checks that the table `settings` has exactly the columns `key` and `value` and that exactly one row has `key = 'unified_api_key'`, and that the value is one plain token of 8 to 512 printable characters; any surprise is a refusal (`ZEN-CONN-06`, with a code: `no-file`, `unreadable`, `schema`, `no-key`, `bad-key`). The normal connect then tests the key against the gateway (`reach`) and saves it the way a pasted key is saved. It goes only to a gateway on that app's own known port, is in no response, log, event or audit line (the audit says `keyFrom: "freellmapi"`), and the page never sees it. The table and row are data in `src/core/app-key.ts` [TO VERIFY for other versions].
- **OmniRoute is not read.** It keeps its keys encrypted in its own database, and ZenArch does not open or decrypt that file. The key screen sends you to OmniRoute's **API Manager** page (`/dashboard/api-manager`, from OmniRoute's own guide `docs/guides/MANAGEMENT-AUTH.md`): create a key there, copy it (it is shown once) and paste it.

## Several gateways
You can save up to 10 gateways, for example FreeLLMAPI and OmniRoute side by side. One of them is active: the chat uses it.

- **Settings, Local model, Saved gateways:** each gateway has **Test**, **Edit** and **Remove** (click Remove twice). **Add a gateway** asks for a name, the endpoint, the key if one is needed, and whether the model accepts images. An empty name takes the host and port.
- **The Model menu under the chat box:** each saved gateway is a source. Open one to read its models from that gateway; click a model to make that gateway active with it.
- **Each key goes only to its own gateway.** Test and chat send a saved key only to the saved endpoint of the gateway it belongs to. A test of an endpoint you just typed sends only the key you typed with it.
- Every add, edit, removal and switch is written to the audit log (`assistant.gateway.save`, `assistant.gateway.remove`, `assistant.gateway.use`), with the gateway id and never the key.

The fields above the list (endpoint, key, model, Use a local model) edit the active gateway.

## Find a gateway by itself (P6-126)
`POST /api/assistant/detect` looks for gateways without any address typed. It asks a fixed list of loopback places at once, `GET /v1/models` with a limit of 5 seconds, redirects refused and the body capped: ports 31415 and 3001 (FreeLLMAPI), 20128 (OmniRoute), 11434 (Ollama), 1234 (LM Studio), and every saved gateway. No other host, no port scan.

The answer is `{ "gateways": [ { kind, port, endpoint, gatewayId?, name, state, models?, routes?, suggested?, code?, confirmed } ] }` (`routes` and `suggested` for a `ready` row, see below). `state` is `ready` (a model list), `needs-key` (401 or 403), `error` (anything else, with a `code`: `slow`, `redirect`, `too-large`, `bad-answer`, `no-model` or `http-<status>`) or `absent` (the port refused). A saved gateway on a known place is one row, with its `gatewayId`.

With `{ "stream": true }` in the body the answer is NDJSON instead (P6-163): `{ "installs": [...] }`, `{ "expect": [ { kind, port, gatewayId? } ] }` (the places it asks), one `{ "gateway": row }` per place as soon as that place answered, then `{ "done": true }`. The connect screen uses it, so a slow gateway keeps only its own tile "looking"; the screen chooses a tile when every place answered, or after 2.5 seconds with what it knows. The second sign of a place is read at the same time as its model list, and the installs are looked at once per 30 seconds.

- **A key is never sent to a place that was only found.** A saved key goes only to the saved endpoint of its own gateway; a saved gateway on a known port with another path is a row of its own and the known place gets no key.
- **The kind is a guess from the port.** `confirmed` is true only when `GET /` (no key) gives a second sign: Ollama's exact text "Ollama is running" and a FreeLLMAPI page title [TO VERIFY]. OmniRoute and LM Studio have no sign we trust, so they stay unconfirmed: the screen says "a gateway on port N".

## Connect in one step (P6-128)
`POST /api/assistant/connect` (a write, not on the phone) connects a gateway and streams ndjson, one line per step as it happens. Body: `{ gatewayId }` of a saved gateway, or `{ kind, port }` of a known place, or `{ endpoint, name? }` typed by hand; optional `key`, `model` and `lang` (`"en"` or `"ar"`, the language of the greeting); `again: true` stores the two messages again.

Steps, in order: `reach` (read the model list), `key`, `model`, `hello`, `check`. Each is `{ step, state: "now" | "done" }`; `reach` done has `models`, `key` done has `used`, `model` done has `model` and `automatic`, `hello` now has `model` and `attempt`, `hello` done has `model` and `text`, `check` done has `rows`. A failure is `{ step, state: "failed", code, error }` and the stream ends. `key` fails with `needs-key` (the gateway answered 401 or 403 and no key was given) or `key-refused` (with a key). The last line is `{ done: true, thread, gatewayId, model, automatic, greeted }`.

- **The hello is a real chat request**: the assistant skill, a fixed instruction (greet in the language, at most three short sentences, who you are, where you run, one thing to try), no tools. If a model fails (`no-model`, `gateway-error`, `empty`, `slow`; 45 s to the first byte), the next candidate is tried, at most three. A key or quota error stops at once.
- **Nothing is saved before the hello answered.** Then the gateway is saved (no second one for the same endpoint), with its key, made active with the model, and the local model is switched on. The model is saved as "" (automatic) when you did not choose one and the gateway's own route answered. Any failure before that leaves every file as it was. A page that closes stops the requests and saves nothing. A second connect while one runs gets 409.
- **Two messages**, once per gateway (remembered as `greeted` beside the gateway in `assistant.json`), in a new thread, or the default one if it is empty: the model's greeting, then the check, written by ZenArch with `from: "zenarch"` and `data: { kind: "check", rows }`. Rows are `gateway`, `model`, `server`, `sensors`, `disk` and `claude-code`, each `{ id, state: "ok" | "weak" | "broken" | "off", more? }`, from the real checks and never from the model. In later history the model sees that message only as a user line that says it came from ZenArch.
- The audit has one `assistant.connect` line: the gateway id, the steps reached and the code. Never the key.

## Stay connected (P6-132)
While at least one page is on the live stream and the local model is on, the server looks at the active gateway with the light `GET /models`: every 60 s, every 20 s while it is down, and at once after a chat reply that failed with `unreachable`. It never sends a chat request for this, and with no page open it sends nothing. A failed look is tried again after 1, 2 and 4 s (three retries) before the state says `down`; a 401 or 403 is `needs-key` at once, with no retry.

The state is `{ state: "up" | "down" | "needs-key", gatewayId, since, code?, offer?, switched? }`. It goes out as the live stream event `gateway` (PC pages only) with the data `{ "watch": <state or null>, "always": <true or false> }`, at connect and at each change, and it is in `GET /api/assistant` as `gatewayWatch` (same object). `null` means nothing was looked at yet, or the local model is off.

- **Another gateway never takes over silently.** When the active one is down, only the other SAVED gateways are looked at. One that answers is offered: `offer: { gatewayId, name }`. `POST /api/assistant/switch` with `{ gatewayId }` makes it active (a gateway that does not answer is refused with 409) and `{ gatewayId, always: true }` also saves "always". `{ always: false }` alone turns "always" off. With "always" on (file `gateway-switch.json`, off by default) the watcher switches by itself and says so: `switched: { from, name }` in the state and an `assistant.gateway.switch` audit line with `auto: true`. When the first gateway comes back, nothing switches by itself.

## The automatic model (P6-127)
Test and detect answer with `routes` (the gateway's own automatic routes that it really lists, each `{ id, group }` with group `auto` or `fusion`) and `suggested`. The routes are `auto`, `auto:*`, `auto/*`, `fusion` and `fusion:*`. The suggestion is the last model that worked if it is still listed, else `auto`, else a preferred automatic route, else the first model that is not an embedding, image, speech, rerank or moderation model. `fusion` is never suggested.

The model list is no longer cut at 500: routes come first, then the rest sorted, up to 5000 ids. If you turned the local model on without choosing a model, the chat uses the suggestion at send time (it is not saved).

## Conversations
Each target keeps its own conversation. The local one lives in `chat/_local/` in the ZenArch home. ZenArch sends the gateway the last 20 messages of it (at most 24000 characters), after one system message (the assistant skill, P6-130). One reply runs at a time.

## What the model is told (P6-130)
The system message is built from files in `assets/assistant/` that ship with ZenArch: `SKILL.md` (who the assistant is, how to speak to a beginner, what it cannot do), the line that asks it to answer in the language of your last message, a few facts, and at most two **topics** that match words in your question (English, Arabic or French): connect, sessions, decisions, tasks, modes, repair, phone, privacy. The whole message stays under 1200 words.

The facts are made by code, and are only: the ZenArch version, the gateway name and model id, and four counts (sessions working, waiting for the human, stuck, open tasks). No session or project name, no path, no message text. The message goes through the send gate for `local-model` like the rest. If a skill file is missing or unreadable, the chat still works and only the language line is sent.

## Tools and buttons (P6-131)
The assistant may call tools, in the OpenAI chat format (`tools` in the request, `tool_calls` in the reply, streamed or not). ZenArch runs them and sends the results back. At most **4 rounds** of tools, then one last request without tools. The text of every round still streams to the page, and Stop works in every round.

| Tool | What it does |
|---|---|
| `zenarch_situation_report`, `zenarch_needs_you`, `zenarch_pending_decisions`, `zenarch_recent_activity`, `zenarch_agents` | The read-only tools of the MCP server ([mcp.md](mcp.md)). No full folder path. |
| `zenarch_help` `{ topic }` | Returns the short guide of one topic (the files of `assets/assistant/topics/`). |
| `zenarch_suggest` `{ action }` | Offers one button. It runs nothing. |

- **What goes to the model.** Each result passes the send gate for `local-model` (as it already passes the one of the MCP tools; the stricter wins): protected data is replaced by a placeholder and the hold is audited. A result is cut to 6000 characters; JSON stays valid (long lists are shortened and the result says so), other text is cut.
- **Buttons.** `action` is one of: `open-health`, `open-settings`, `open-tasks`, `open-decisions`, `open-sessions`, `run-check`, `repair`, `restart`, `connect-claude`. ZenArch checks the id and adds one line to the reply stream, `{ "action": "<id>" }`, for the page to draw a button. At most one per reply; a second one gets an error as its tool result. The page draws the buttons in a later part; only a click will run anything, through the usual routes and the policy engine.
- **A model that makes up a tool, or sends bad arguments,** gets a short error as the tool result. Nothing throws.
- **A gateway or model without tool support.** If the first request that carries tools fails with HTTP 400, 404, 422 or 501, ZenArch sends it again once without tools and remembers it for that gateway and model until ZenArch restarts (memory only). HTTP 401, 403, 429 and 5xx are not retried.
- **Audit.** Each tool run writes `chat.local.tool` with the tool name as the target: no arguments, no result. A held result writes `send.held` with the level and reason, never the content.
- There is no setting for tools: they are on whenever the local chat is.

## How long a reply may take (P6-129)
The limit is on silence, not on the whole reply. A gateway may be silent for 180 seconds before its first byte (a model may still be loading), then for 60 seconds between two bytes (a keep-alive line counts). A long reply that keeps coming is never cut for its length. A Stop ends a reply at any time.

## Errors you may see
Each failure also has a stable `code`. The reply stream ends with `{ "error": "<sentence>", "code": "<code>" }` (the sentence is the same as before, for old clients). The text of a response is never put in an error.

| Code | When | Sentence |
|---|---|---|
| `unreachable` | no connection | could not reach the gateway |
| `key-refused` | HTTP 401 or 403 | HTTP 401 |
| `no-model` | HTTP 404, or the gateway lists no model | HTTP 404 |
| `quota` | HTTP 429 | HTTP 429 |
| `slow` | the silence limit above | the gateway took too long |
| `cut-off` | the connection broke during the reply | the gateway reply was cut off |
| `empty` | no text came | the gateway sent an empty reply |
| `stopped` | you pressed Stop | stopped |
| `gateway-error` | HTTP 5xx or another status, or a redirect | HTTP 500 |
| `bad-answer` | the answer is not what a gateway sends, or too large | the gateway did not answer with JSON |

Other sentences you may see:
- **"the endpoint must be http on 127.0.0.1, ::1 or localhost"**: ZenArch only talks to a gateway on your own computer.
- **"HTTP 401"** on Test connection: the gateway refused the key.
- **"could not reach the gateway"**: the gateway is not running, or the port is wrong.
- **"the gateway answered with a redirect, which is refused"**: point the endpoint at the final address.

## What the screen does with errors, buttons and the watch (P6-136)
- **Stop.** While a local reply streams, a Stop button takes the place of Send. It ends the request; the text that had arrived stays in the log (the page keeps it, the server did not store it), and nothing is shown as an error.
- **Every error code is one plain sentence and one button.** `key-refused` and `needs-key`: change the key (opens the connect screen). `unreachable`: search again (the connect screen looks again by itself). `no-model` and `bad-answer`: choose another (opens the model menu). `quota`: use another gateway or model (the model menu). `slow`, `cut-off`, `empty`, `gateway-error`, `offline`: try again (sends the message again). `stopped` has no button. A code the page does not know gets a general sentence and "Try again". The raw text of the error is only behind **Details**.
- **The button a reply suggests.** The stream line `{ "action": "<id>" }` draws one button under that reply. The ids are the closed list of the server; an unknown id draws nothing. The button goes through pages and routes that already exist: the `open-*` ids go to that page, `run-check` goes to Health (which reads every check when it opens), `connect-claude` opens the connect screen, and `repair` (`POST /api/policy/repair/run`) and `restart` (`POST /api/restart`) ask for one confirmation and then send `{ "confirm": true }`.
- **The gateway watch.** The status pill in the top bar and the dot of the chat follow the live event `gateway`: green when it answers, ochre when it wants a key, red when it is down. When it is down and another saved gateway answers, one card in the chat asks "X stopped. Go on with Y?" with Yes, and a small "Always do this" that is saved with the Yes (`POST /api/assistant/switch`). After an automatic switch the card says so and offers to turn it off.
- **The model menu** of a gateway starts with **Automatic** (the default, saved as no model) with what it means, then the routes the gateway really lists in plain names (fast, smart, coding; "several models together, slower" for fusion), then **A certain model**, a search over the full list that shows at most 40 names. The menu scrolls inside its own box, so it never runs longer than the screen.
- **The row under the box** shows only the model choice. The project, the mode, the branch and the usage fold behind **More**; once opened it stays open (kept in this browser). What is not built yet is not shown.
- **Health page.** **Repair what you can** and **Restart ZenArch** ask once, show the moving mark while they run, and after a restart the page waits for ZenArch and says when it is back.

## For testers
`npm run acceptance` includes `test/acceptance-local-model.test.ts`: a tiny OpenAI-compatible server written in the test plays the gateway, and the test checks the whole flow, and that the key never appears in a response, a log or any other file of the home.
