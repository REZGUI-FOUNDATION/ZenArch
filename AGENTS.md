# AGENTS.md

The **single source of rules** for AI coding agents (Claude Code, Codex, OpenCode, Gemini and others) working in this repository. `CLAUDE.md` and `GEMINI.md` only point here and add tool-specific notes; if they ever disagree with this file, this file wins. Humans: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Entry points for each agent
- **Read this file natively:** Codex CLI, GitHub Copilot (chat, coding agent and code review), Cline, Roo Code, JetBrains Junie, OpenCode, Kilo Code and Devin, according to their docs (checked 11/12/2026).
- **Claude Code:** `CLAUDE.md` imports this file (`@AGENTS.md`).
- **Gemini CLI:** `.gemini/settings.json` adds this file to its context; `GEMINI.md` points here too.
- **Aider:** run with `--read AGENTS.md`.
- **Cursor, Windsurf, Zed, Amp and others:** listed as readers on [agents.md](https://agents.md); [TO VERIFY] in their own docs. If your tool does not load this file, tell it to read `AGENTS.md` first.

## What this project is
ZenArch, the human gateway to everything, is a light, universal local web app (Node.js + TypeScript on `127.0.0.1`; storage is the built-in `node:sqlite` as a rebuildable index plus append-only JSONL; the UI is React 19 + Tailwind 4 built with Vite into static files; everything except the small core is a plugin) that sits above AI agents and tools. It reads their status, shows one screen, and brings up only what needs a human decision. Read [README.md](README.md), [ROADMAP.md](ROADMAP.md), [llms.txt](llms.txt) and [docs/ENTITY-MODEL.md](docs/ENTITY-MODEL.md) first.

## Naming
- Name: **ZenArch** (capital Z and A). Repository: https://github.com/REZGUI-FOUNDATION/ZenArch. Planned npm package and command: `zenarch`; default address `http://127.0.0.1:3700` (targets for the first release, nothing published yet).
- ZenArch was called ACC (Agent Central Command) until 10/12/2026, then briefly ZenarCh; treat ACC and ZenarCh in old files as ZenArch.

## Hard rules
1. **Do not invent.** No made-up APIs, versions, results, benchmarks, numbers or sources. If you do not know, say so and write `[TO VERIFY]` (to check) or `[TO COMPLETE]` (to fill in).
2. **No "done" without evidence.** State what you ran and what it showed. Keep facts apart from assumptions.
3. **Keep the core light.** It must run on a weak laptop (dual-core CPU, 8 GB RAM). No Postgres, Redis or Docker in the core; no Next.js server, no Electron, no `better-sqlite3` or `node-pty`, no Python core; no heavy dependency without an issue that justifies it.
4. **Native first, no keys.** Never add code that asks for or stores API keys or subscription tokens, routes a model through a proxy (for example by overriding `ANTHROPIC_BASE_URL`), rotates accounts, or runs an agent outside its official interactive mode (for Claude: no `claude -p` / `--print`, no Agent SDK, no `--dangerously-skip-permissions`). This rule covers ZenArch itself (product code and adapters). Repository CI is the one exception: the maintainers may run review bots on an API key they pay for, off by default behind a kill switch (decision of 11/12/2026, see [docs/automation.md](docs/automation.md)). Board amendment of 13/12/2026 (#132): the cockpit may chat with a **local** OpenAI-compatible gateway that the user runs (examples, none official: FreeLLMAPI, OmniRoute, Ollama, LM Studio). Loopback addresses only, off by default, the user's key kept only in the ZenArch home with owner-only access, never logged or sent to the browser; it never changes Claude Code's config or `ANTHROPIC_BASE_URL` and never rotates accounts (see [docs/local-model.md](docs/local-model.md)). Board amendment of 14/12/2026 (godmode): a new chat started from the cockpit may use Claude Code's own `--permission-mode bypassPermissions`, only when the board picks "Bypass permissions" under the chat box and confirms a warning; each launch is audited with its mode. `claude -p` and the Agent SDK stay refused. Board amendment of 15/12/2026 (phase 6, Q3): an official chat channel plugin (first: Telegram) may keep the **bot token** the user enters for that channel. Off by default; the token kept only in the ZenArch home with owner-only rights, never logged and never sent to the browser; the plugin runs isolated; the send gate lets only S0 and S1 out by default. It never covers a model key or a subscription token.
5. **Privacy fails closed. No telemetry.** Never add a path that sends user data to a remote service silently or as a fallback. Never add analytics, crash reporting or usage tracking.
6. **Local by default.** The server binds to `127.0.0.1`. Any wider binding must require authentication and be off by default.
7. **Do not rebuild what exists.** ZenArch connects to tools through small adapters; it does not reimplement them.
8. **Describe layers by role.** In code and docs, name the role (interactive agent session, agent company, protocol agent), not one product. Products appear only as examples.
9. **Write our own code.** No code copying: write everything ourselves from ideas. A rare exception needs explicit board approval and an entry in THIRD_PARTY_NOTICES.md. See "Code reuse" in CONTRIBUTING.md.
10. **Stay in scope.** One focused change per pull request. Do not reformat or refactor unrelated code.
11. **Only publish numbers a script can regenerate.** No hand-typed counts in README, docs or release notes.
12. **Small files.** Target 600 lines per file, 800 lines maximum (CI enforces it).
13. **Status comes from signals, never from the screen.** Read agent status only from hooks and OSC 7501. Never parse terminal screen text.
14. **Everything goes through ZenArch** (board 14/12/2026). A plugin never calls another plugin directly. Every request between plugins passes the event bus, the policy engine and the audit log, so the map draws only links that really exist.

## Intent: what we want, and what we refuse
Use this list to say "no" early, before any code is written. A refused item stays refused even if it is well made; to change the list, open an issue for the maintainers.

**Wanted**
- Small adapters that read status from an existing tool (four families: orchestrators, harnesses, providers and gateways, bots).
- Corrections to facts in the docs and in [docs/comparison.md](docs/comparison.md), each with its source URL and date.
- Tests, Windows fixes, and anything that makes ZenArch lighter or faster on a weak laptop.
- Plugins for new features: everything except the small core is a plugin.

**Refused, even if well made**
- Anything that needs an API key, a subscription token, a model proxy or a non-interactive agent mode inside ZenArch (rule 4). Board amendment 13/12/2026: chat with a local OpenAI-compatible endpoint, loopback only, opt-in, is allowed. Board amendment 15/12/2026: the bot token of an official chat channel plugin, opt-in, is allowed.
- Telemetry, analytics or any silent upload (rule 5).
- Heavy runtimes in the core: Postgres, Redis, Docker, Electron, a Next.js server, a Python core (rule 3).
- Native desktop or mobile apps: the browser is the only platform.
- Built-in models: ZenArch is a harness, not a model (no bundled NLP or embedding models in the core).
- Reading agent status from the screen (rule 13).
- Copied code (rule 9), invented facts (rule 1), hand-typed numbers (rule 11).
- Pull requests that mix topics, reformat unrelated files, or touch many areas at once (rule 10).

**Core rules and plugin freedom.** The refused list binds this repository: the core and the official plugins. It does not limit what users build for themselves. A community plugin, published outside this repository, may do what the core never will (run a local model, use the user's own API key for another service, watch markets or a car), as long as it declares its permissions, runs isolated (phase 4) and sends every action through the policy engine. The deny list (risk level L4) still applies to it. Such a plugin is never adopted into the official bundle while it breaks a hard rule. See [docs/ENTITY-MODEL.md](docs/ENTITY-MODEL.md).

**Size ladder**
- Target: under 200 changed lines per pull request (changelog fragments and generated files excluded).
- Bigger is possible only after an issue agrees on the plan; split it into parts that each work alone.

## Agent workflow (step by step)
Follow these steps in order. A human drives the agent and owns the result.
1. **Read first:** this file, then [README.md](README.md), [ROADMAP.md](ROADMAP.md) and [CONTRIBUTING.md](CONTRIBUTING.md). Do not skim the hard rules.
2. **Pick one task.** Run `node scripts/tasks.mjs next` to get the next ready task from the public task board in [tasks/](tasks/README.md), and put its ID in your PR title. Its milestone, with the goal behind it, is in [docs/roadmap/](docs/roadmap/README.md). A change with no task row needs an issue: if none exists, stop and ask the human to open one. Check the intent list above.
3. **Plan in a few lines** before editing: the files you will touch, what changes, how you will check it. Show the plan to the human.
4. **Branch from `main`** with a Conventional Commits prefix: `docs/...`, `fix/...`, `feat/...`.
5. **Change only what the plan says.** Keep files under 600 lines (800 maximum).
6. **Add one changelog fragment** in `changelog.d/<type>/`, ending with `(thanks @github-name)` of the human owner.
7. **Run the local checks** and keep their output for the evidence:
   - `node scripts/changelog.mjs check`
   - No tracked file over 800 lines, and README under 400 lines (the same tests run in `.github/workflows/checks.yml`).
   - The tests of the code you touched (once code exists).
8. **Commit:** the human signs off (`git commit -s`); add a `Co-authored-by:` trailer for the agent.
9. **Open the pull request** with the template. Fill "Evidence" with real commands and results, and list what you did not check. Leave "Author readiness" for the human; never tick it.
10. **Answer review comments** (human or bot) with a fix or a short reason. Never resolve a thread without doing one of the two.

If a step fails twice the same way, stop and report what you saw instead of guessing.

## Every pull request
- Add one changelog fragment in `changelog.d/<type>/` (see [changelog.d/README.md](changelog.d/README.md)). Never edit `CHANGELOG.md` by hand.
- Commits use Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`) on a branch with the same prefix (`feat/...`).
- Commits are signed off (`git commit -s`) by the human who submits them (DCO). An agent never signs off on its own behalf.
- If an agent wrote part of the change, add a `Co-authored-by:` trailer for it, and say so in the pull request.
- A change to production code carries its test in the same pull request (once code exists).

## AI-authored pull requests
- The human who opens the pull request has read, understood and tested every line.
- Low-effort pull requests (unrelated edits, invented facts, untested code, generated filler) are closed without review.

## Working here
- Repository files are in English, in short sentences.
- Prefer scripts that spend no tokens for status and metrics; reserve model calls for judgment.
- Useful scripts: `node scripts/changelog.mjs check` (validate fragments), `node scripts/changelog.mjs build --version X.Y.Z` (dry run; add `--write` to apply), `node scripts/changelog.mjs stats` (release numbers from git), `node scripts/measure-leads.mjs --seconds 60` (memory and CPU of ZenArch and each interactive session, for the lead cap).
- Code layout: `src/core/` holds the core: `paths.ts` (the data root `~/.zenarch` or `ZENARCH_HOME`), `manifest.ts`, `registry.ts`, `loader.ts` and `config.ts` (plugins), `events.ts` (event bus), `journal.ts` (raw event log), `audit.ts` (hash-chained audit log), `index-db.ts` (rebuildable SQLite index of the journal), `status.ts` (pure session status reducer), `needs-you.ts` (the list of sessions that wait for the human), `sitrep.ts` (the situation report), `signals.ts` (signals ZenArch records itself: event bus, then audit log, then journal), `autorun.ts` (the auto-run signal and its fold), `contact.ts` (the direct-contact signal and its fold), `agents.ts` (generic agent rows of an agent company and their fold), `local-model.ts` (the assistant choice and the local gateway settings and key file), `local-model-client.ts` (loopback-only streaming client for the gateway), `git-branch.ts` (the branch of a session's folder, read from its .git files), `decisions.ts` (pending permission requests written by the decision hook, and the answer file it waits for), `decisions-clean.ts` (removes stale decision files at start and every minute), `plugin-flags.ts`, `plugin-child.mjs`, `plugin-host.ts` and `plugin-supervisor.ts` (third-party plugins in their own process, see `docs/plugin-isolation.md`), `plugin-tree.ts`, `plugin-check.ts` and `plugin-lock.ts` (the plugin check, lock and rollback, see `docs/plugin-check.md`), `autonomy.ts` and `autonomy-store.ts` (autonomy rules, see `docs/autonomy.md`), `sensitivity.ts`, `sensitivity-rules.ts` and `send-gate.ts` (sensitivity labels and the send gate), `budgets.ts` and `budget-counters.ts` (budgets), `secrets-written.ts` and `secrets-audit.ts` (secrets written to files, see `docs/budgets.md`), `control.ts` (the control state in `<home>/control/`: JSON documents and append-only record logs, never touched by an index rebuild), `tasks.ts` (task records in the control log `tasks` and their fold), `recurrence.ts` (the rule of a recurring task or a one-off reminder and its pure next run, in local time), `recurring.ts` (recurring task templates and the minute scheduler that creates each due task once), `register.ts` (the agent register: sessions and agent-company agents in one list, heartbeat and queue, pure), `brief.ts` (the Markdown brief a lead gets for a task, pure), `delegations.ts` (which lead holds which task, one level only), `steps.ts` (human steps of a task and how they move it, pure), `receipts.ts` (receipts in the control log `receipts`: the lead's claim and ZenArch's proof apart), `proof.ts` (the proof of a session's work, read from the journal only), `undo.ts` (the effect and undo line of a receipt, shown and never run), `leads.ts` (the human's "may lead" marks in `control/leads.json`), `limits.ts` (the lead cap in `control/limits.json` and the free lead slots), `attention.ts` (the attention level of each alert, what it does, "why now?" and the quiet-hours route, pure, see `docs/design/P2-decisions.md` section 6), `quiet-hours.ts` (the quiet hours in `control/quiet-hours.json`, when they hold and when the digest comes), `ics.ts` (calendar events from iCalendar text and the occurrences of one day, labelled S2, pure), `mail-headers.ts` (From, Subject and Date of local `.eml` files or one mbox file, never a body, labelled S2), `devices.ts` (device events of a device plugin folded into one row per device, observe only; vehicles and machines read only), `sync-merge.ts` (the merge of the control logs of two devices by origin and sequence number, pure, see `docs/design/P10-001-sync.md`), `humans.ts` (human identities and roles in `control/humans.json`: one owner, approvers and viewers, changed by the owner only, see `docs/design/P10-040-many-humans.md`); `src/sensors/` holds zero-dependency `.mjs` sensors that Claude Code runs directly as `node <file>` (they never import `.ts` files or packages; a `.d.mts` types them for the core): `secrets.mjs` (secret scanner), `observe.mjs` (hook that appends to the journal; speed check: `node scripts/bench-hook.mjs`), `statusline.mjs` (statusLine wrapper that saves `rate_limits`), `written-secrets.mjs` (post-write secret check, called by `observe.mjs`), `append-line.mjs` (appends one journal line, newline first after a torn line), `decide.mjs` (decision hook for permission requests, fails open; not installed yet; see `docs/decisions.md`), `answer-mac.mjs` (the answer key and the mac the server signs each answer with and the decision hook checks, see `docs/design/P2-118-answer-proof.md`), `locks.mjs` (file locks in `control/locks/` with a 10-minute lease, shared by the lock hook and the server), `lock.mjs` (lock hook on file edits, fails open; installed by `zenarch setup`; see `docs/locks.md`), `risk.mjs` (the risk level and kind of action of one tool request, pure, see `docs/design/P2-030-policy-engine.md`), `device-levels.mjs` (the level of one device action: L4 for safety kinds, vehicles, machines and disable or override actions, L3 otherwise, pure, see `docs/design/P9-060-device-safety.md`); `src/adapters/claude-code/` holds the interactive agent session adapter (`cursor.ts`, `watcher.ts`, `discover.ts`, `plugin.ts`); `src/adapters/paperclip/` holds the agent company adapter, read only (`normalize.ts` allow-list and status mapping, `client.ts` GET-only loopback client, `plugin.ts` polling plugin; `node scripts/paperclip-fixture.ts` records a redacted fixture); `src/server/` holds the local read-only server on `127.0.0.1` (`guard.ts` Host, Origin and token checks and the security headers, `http.ts` the server and the token-to-cookie swap, `source.ts` the data it reads, `static.ts` safe UI file serving, `sse.ts` the live stream, `audit-route.ts` the read-only audit view at `/api/audit`, `write.ts` the shared checks of every write route, `autonomy-route.ts` the autonomy rules at `/api/autonomy`, `decisions-route.ts` the pending permission requests at `/api/decisions` and the answer at `/api/decisions/answer`, `assistant-route.ts` the local model settings and chat routes, `tasks-route.ts` the tasks and recurring tasks at `/api/tasks`, with the calendar runs at `/api/tasks/calendar`, `agents-route.ts` the agent register with heartbeat, queue length and lead marks at `/api/agents`, the mark at `/api/agents/lead`, and the lead cap at `/api/agents/limits`, `locks-route.ts` the file locks at `/api/locks` and the human release at `/api/locks/release`, `attention-route.ts` the quiet hours at `/api/attention/quiet`, `serve.ts` the wiring behind `npm run serve`); `src/cli/` holds the `zenarch` command (`main.ts` command table, `status.ts`, `serve.ts`, `run.ts` records auto runs, `audit.ts` verifies the audit chain, `plugins.ts` checks, accepts and rolls back plugins, `backup.ts` backs up and restores the data home); tests live in `test/` and use `node:test`. Node runs the TypeScript sources directly (type stripping), so there is no build step yet.
- Commands: `npm ci`, then `npm run typecheck` (strict), `npm test`, and `npm run check:size` (600 lines target, 800 maximum). `npm run serve` starts the read-only server and prints the start URL once; `npm run zenarch -- status` prints the situation report (`--json` for JSON). CI runs them on Windows, macOS and Linux with Node 24 and 26.
- Stack, locked: Node 24 LTS minimum, TypeScript, `node:sqlite` + JSONL, React 19 + Tailwind 4 via Vite, MIT + DCO; do not choose another.
