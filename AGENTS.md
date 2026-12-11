# AGENTS.md

The **single source of rules** for AI coding agents (Claude Code, Codex, OpenCode, Gemini and others) working in this repository. `CLAUDE.md` and `GEMINI.md` only point here and add tool-specific notes; if they ever disagree with this file, this file wins. Humans: see [CONTRIBUTING.md](CONTRIBUTING.md).

## What this project is
ZenArch (working name: Artificial Superintelligence Central Command) is a light, universal local web app (Node.js + TypeScript on `127.0.0.1`; storage is the built-in `node:sqlite` as a rebuildable index plus append-only JSONL; the UI is React 19 + Tailwind 4 built with Vite into static files; everything except the small core is a plugin) that sits above AI agents and tools. It reads their status, shows one screen, and brings up only what needs a human decision. Read [README.md](README.md), [ROADMAP.md](ROADMAP.md) and [llm.txt](llm.txt) first.

## Naming
- Name: **ZenArch** (capital Z and A). Repository: https://github.com/REZGUI-FOUNDATION/ZenArch. Planned npm package and command: `zenarch`; default address `http://127.0.0.1:3700` (targets for the first release, nothing published yet).
- ZenArch was called ACC (Agent Central Command) until 10/12/2026, then briefly ZenarCh; treat ACC and ZenarCh in old files as ZenArch.

## Hard rules
1. **Do not invent.** No made-up APIs, versions, results, benchmarks, numbers or sources. If you do not know, say so and write `[TO VERIFY]` (to check) or `[TO COMPLETE]` (to fill in).
2. **No "done" without evidence.** State what you ran and what it showed. Keep facts apart from assumptions.
3. **Keep the core light.** It must run on a weak laptop (dual-core CPU, 8 GB RAM). No Postgres, Redis or Docker in the core; no Next.js server, no Electron, no `better-sqlite3` or `node-pty`, no Python core; no heavy dependency without an issue that justifies it.
4. **Native first, no keys.** Never add code that asks for or stores API keys or subscription tokens, routes a model through a proxy (for example by overriding `ANTHROPIC_BASE_URL`), rotates accounts, or runs an agent outside its official interactive mode (for Claude: no `claude -p` / `--print`, no Agent SDK, no `--dangerously-skip-permissions`).
5. **Privacy fails closed. No telemetry.** Never add a path that sends user data to a remote service silently or as a fallback. Never add analytics, crash reporting or usage tracking.
6. **Local by default.** The server binds to `127.0.0.1`. Any wider binding must require authentication and be off by default.
7. **Do not rebuild what exists.** ZenArch connects to tools through small adapters; it does not reimplement them.
8. **Describe layers by role.** In code and docs, name the role (interactive agent session, agent company, protocol agent), not one product. Products appear only as examples.
9. **Write our own code.** No code copying: write everything ourselves from ideas. A rare exception needs explicit board approval and an entry in THIRD_PARTY_NOTICES.md. See "Code reuse" in CONTRIBUTING.md.
10. **Stay in scope.** One focused change per pull request. Do not reformat or refactor unrelated code.
11. **Only publish numbers a script can regenerate.** No hand-typed counts in README, docs or release notes.
12. **Small files.** Target 600 lines per file, 800 lines maximum (CI enforces it).
13. **Status comes from signals, never from the screen.** Read agent status only from hooks and OSC 7501. Never parse terminal screen text.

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
- Useful scripts: `node scripts/changelog.mjs check` (validate fragments), `node scripts/changelog.mjs build --version X.Y.Z` (dry run; add `--write` to apply), `node scripts/changelog.mjs stats` (release numbers from git).
- Code layout, build and test commands for the app: not defined yet. This file will be updated when the first code lands. Until then, use the locked stack above (Node 24 LTS minimum, TypeScript, `node:sqlite` + JSONL, React 19 + Tailwind 4 via Vite, MIT + DCO); do not choose another.
