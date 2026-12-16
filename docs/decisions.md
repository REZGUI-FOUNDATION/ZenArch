# Decisions: answering permission requests from ZenArch

Phase 2, milestone M2-A ([#177](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/177)). When a watched Claude Code session asks for a permission, the request can show as a card in **Needs you**, and **Allow** or **Deny** there answers the agent. If ZenArch does not answer in time, or anything goes wrong, Claude Code keeps its own permission prompt.

**State:** the hook, the server routes, the card, the audit and the tests are built. The hook is **not installed by anything yet**: `zenarch setup` will install it (P2-011) after a live check in a real session (P2-010). Until then nothing on your PC changes.

## How a request reaches the card
1. Claude Code runs the decision hook `src/sensors/decide.mjs` as a `PermissionRequest` command hook. Docs (read 14/12/2026): https://code.claude.com/docs/en/hooks, sections "PermissionRequest input" and "PermissionRequest decision control".
2. The hook first asks the policy engine (P2-036): when the engine allows (a remembered approval, an autonomy rule, godmode) it prints allow at once; when the engine refuses (a deny list) it prints deny. Only an `ask` goes on.
3. The hook writes one redacted file, `<home>/decisions/pending/<id>.json` (temp file + rename, owner-only), then waits for `<home>/decisions/answers/<id>.json`, checking every 250 ms.
4. The server lists the waiting requests at `GET /api/decisions` (expired and answered ones hidden) and sends a `decisions` event on the live stream when one appears, is answered or ends.
5. The card shows the tool, its risk level (L0 to L4, from the policy engine, as a circle filled one quarter per level, the level and a word, so it never relies on colour), one short line of its input (the command, the file, the address), the project, the session and the seconds left.
6. **Allow** sends `POST /api/decisions/answer` with `{ id, behavior: "allow" }`. **Always allow here** (shown only below L3, with a project folder) sends `always: true` too: ZenArch saves `{ project (the folder's last part, as the policy hook names it), tool, exact command }` in `control/approvals.json`, and in normal mode the policy engine allows that same command in that same project from then on. It is never saved for L3 or L4; the audit entry says `always: true` and never holds the command. **Deny** opens a short note to the agent (optional, up to 500 characters); Enter sends `{ id, behavior: "deny", message }`.
7. The server checks the request (same origin, JSON, 16 KiB, a pending id that has not expired and has no answer yet), writes the audit entry, then the answer file, signed with its answer key (below).
8. The hook checks the signature, prints the decision for Claude Code, removes both files and exits 0.

The hook prints only `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}`, or the same with `"deny"` and an optional `message`. It never prints `updatedInput` or `updatedPermissions`: ZenArch never changes a tool call and never grants itself a standing permission.

## The answer proof (P2-119, #331)
The server makes a fresh 32-byte key at each start in `<home>/decisions/answer.key` (owner-only). Each answer carries `mac`, an HMAC-SHA256 over its id, behavior and message. The hook obeys only an answer whose mac matches the key; any other answer is treated as no answer (the native prompt), and the hook adds one journal line `decision.refused` with the request id and the reason (`no-key`, `malformed` or `bad-mac`), never the file's content. An agent that runs as the same user can still read the key and sign an answer: the design note [P2-118](design/P2-118-answer-proof.md) says what this does and does not stop. The ACP adapter checks the same mac: an allow without it counts as a deny.

## Failing open
The hook never blocks Claude Code's own prompt for longer than its wait:
- The wait is `ZENARCH_DECIDE_WAIT_MS` (a whole number of milliseconds, 0 to 120000), 25000 by default. `0` turns the hook off.
- No answer in time, a malformed or unknown answer, an input over 1 MiB, stdin not closed within 2 s, a missing data home or any error: the hook prints nothing and exits 0, so Claude Code goes on with its own permission flow.
- If the audit entry cannot be written, the server refuses the answer (500) and writes nothing, so the hook falls back too.

[TO VERIFY] in a live session (P2-010): that exit 0 with no output falls through to the native prompt on this event, and whether the native prompt shows while the hook is still waiting. The answer decides the default wait.

## Privacy and records
- Files only, on this PC: no network in the hook. The server binds to `127.0.0.1` and every route needs its token.
- Secrets in the tool input are redacted by the hook before anything is written, and long strings are cut.
- The audit log gets one `decision.answer` entry per answer (actor `board`, target the request id; detail: `behavior`, `source: "cockpit"`, `tool`, `session`, `message: true|false`). The note's text is not in the log.
- The server removes stale pending and answer files (older than the longest wait plus one minute) at start and every minute.
- `node scripts/decision-share.ts [--days 7] [--home <dir>] [--json]` prints how many permission requests the observer hook recorded and how many were answered from ZenArch, with the share (the phase 2 exit condition). Read only.
- The situation report lists pending requests with their age and their risk level L0 to L4 from the classifier (P2-072); no tool input, no full path and no reason, since the reason can quote the input. The MCP tool `zenarch_pending_decisions` lists them for agents, read only ([mcp.md](mcp.md)).

## Not yet
- Installing the hook (P2-011).

### Reading the key or the token (P2-122)

A read of `decisions/answer.key` or `auth-token` in the data home is deny case D2, in both modes (the policy hook, `src/sensors/deny-list.mjs`), and `zenarch setup --policy` adds `Read(...)` deny rules for the two files, which hold if the hook is missing. The check covers the file tools (Read, Edit, Grep and Glob aimed at the file, or at the data home or `decisions` folder), and shell words that name either file in the spellings the engine knows: `~`, `$HOME`, `%USERPROFILE%`, `$env:USERPROFILE`, `ZENARCH_HOME` (the default `~/.zenarch` always counts too), Windows or POSIX separators, quotes, and a path inside a quoted script such as `python -c "open('...')"`. A search or copy command aimed at a folder that holds them is refused too. A project file that only has the same name (`docs/auth-token.md`) stays allowed, because the whole path is compared.

What a pattern check cannot catch: a path built at run time (`os.path.join(...)`, string pieces), a wildcard (`~/.zenarch/auth-t*`), a link or a shell variable the check does not know, a script or program that reads the file inside itself, and a read by anything that is not an agent tool call. The same OS user can always read these files; this makes the plain way refuse, it is not a wall.
