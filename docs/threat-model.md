# Threat model of the core

Task P4-057, milestone M4-I. Design: [design/P4-009-security-review.md](design/P4-009-security-review.md). Written 15/12/2026 from the code on `main`; each claim names the file that holds it. Where we have not checked a fact, it says [TO VERIFY]. Report a vulnerability as [SECURITY.md](../SECURITY.md) says.

## What ZenArch protects
- **The user's files and agents.** ZenArch can start a chat in a folder and answer permission requests. A forged answer is the worst outcome: it would let an agent act without the human.
- **The data home** (`~/.zenarch` or `ZENARCH_HOME`): the journal (session events, redacted), chats, the audit log, the control state (tasks, autonomy rules), and the local gateway key file.
- **The server token**: whoever holds it can use every route of the local server.
- **The audit log's honesty**: a hash chain (`src/core/audit.ts`); `zenarch audit verify` finds a changed or removed line.

## Who may attack
| Attacker | Example |
|---|---|
| A web page in the same browser | A site that sends requests to `127.0.0.1:3700`, or a DNS name that points to 127.0.0.1 (DNS rebinding) |
| Another user of the same PC | Reads files or connects to the loopback port |
| A plugin | A third-party plugin that reads more than it declared, or calls the network |
| A prompt-injected agent | An agent session that read hostile text and now tries to approve its own actions or to send secrets out |
| A hostile local gateway or agent company server | Answers with huge, malformed or redirecting replies |
| The supply chain | A changed npm dependency or GitHub Action |

Out of scope: an attacker who already runs code as the same user with no agent in between (they own the PC account), and the agent tools' own security.

## Doors and their guards
| Door | Guard | Where |
|---|---|---|
| HTTP server | Binds 127.0.0.1 only. Exact loopback `Host` with the port (stops DNS rebinding). Token at start, swapped for an `HttpOnly; SameSite=Strict` cookie. Strict CSP, `X-Frame-Options: DENY`, `no-store`. | `src/server/http.ts`, `src/server/guard.ts` |
| Write routes | Only the paths in `WRITE_PATHS` accept POST. Each also needs a same-origin `Origin` and `Sec-Fetch-Site`, JSON, and a 16 KiB body. Risky ones need `confirm: true` set by the board (autonomy, forget). | `src/server/write.ts`, `src/server/guard.ts` |
| Static UI files | Served from the built folder only, path checked | `src/server/static.ts` |
| Hook sensors | Zero-dependency scripts that Claude Code runs; input size capped, secrets redacted before writing; they fail open so a bug never blocks an agent | `src/sensors/observe.mjs`, `src/sensors/secrets.mjs` |
| Decision hook | Prints only allow or deny, never new permissions; fails open (no answer means the native prompt, checked live on Windows 11, [decisions.md](decisions.md)). Allows only by a choice of the human, never a plan. Installed by `zenarch setup`. | `src/sensors/decide.mjs` |
| Guardian | A local pipe, no port: one guardian per data home. To stop it a caller must answer its random number with an HMAC made from the server token; the token never crosses the pipe. | `src/core/guardian-lock.ts`, `src/cli/guardian.ts` |
| Safe page | Served by the guardian on the port of the stopped server, 127.0.0.1 only, through the same door and the same write checks as the server. Two actions only (retry, start without plugins), each with `confirm: true`. The log lines it shows lose secrets and the start token. | `src/server/safe-mode.ts`, `src/server/request-gate.ts`, `src/cli/server-log.ts` |
| Headless Claude (cockpit chat and plans) | The user's own `claude`, found on the PATH, started with an argument list and no shell; `CLAUDECODE`, `CLAUDE_CODE_*` (except `CLAUDE_CODE_GIT_BASH_PATH`) and `ANTHROPIC_*` removed from its environment; no credential read or stored. Permission requests go through `--permission-prompt-tool` to `zenarch mcp --permission`: the policy engine first, else a card; only a server-signed answer counts, and no answer in two minutes is a deny. One process per message, few at once. | `src/core/claude-headless.ts`, `src/core/claude-run.ts`, `src/mcp/permission.ts`, `src/server/claude-chat-route.ts` |
| MCP server | stdio only, no port. Every tool reply passes the send gate (S3 never leaves; S2 up to the ceiling). | `src/mcp/stdio.ts`, `src/mcp/tools.ts`, `src/core/send-gate.ts` |
| Local model gateway | Off by default; loopback URLs only, checked again before each request; redirects refused; key file owner-only, never sent to the browser or logged. Turns pass the send gate. | `src/core/local-model-client.ts`, `src/server/assistant-route.ts` |
| Agent company adapter | GET only, loopback only, redirects refused, timeout | `src/adapters/paperclip/client.ts` |
| Plugins | Declared permissions; third-party plugins in their own Node process under the permission model (when the board turns it on, Q1); tree hash checked against the accepted lock before import | `src/core/plugin-host.ts`, `src/core/plugin-lock.ts`, `src/core/loader.ts` |
| Files | `resolveInside` refuses `..`, absolute parts and NUL; folders 0o700, files 0o600 on POSIX; temp file then rename for documents; backups refuse links | `src/core/paths.ts`, `src/core/control.ts`, `src/core/backup.ts` |
| Supply chain | Pinned Actions, CodeQL, gitleaks, osv-scanner, dependency review, DCO | `.github/workflows/`, [SECURITY.md](../SECURITY.md) |

## Known open risks
The internal review (P4-058, [security-review-internal.md](security-review-internal.md)) filed the ones it could act on as issues.
1. **An agent writing into the data home.** Agent tools run as the same user, so file modes do not stop them. The decision hook is installed by `zenarch setup` and now obeys only answers signed by the server (HMAC, [decisions.md](decisions.md#the-answer-proof-p2-119-331)), so a plain forged answer file is refused and logged. What stays open: an agent that can read `decisions/answer.key` can sign an answer itself, and control documents (autonomy rules) and lock entries have no such proof yet. Reading the key or the token by the plain paths is refused (deny case D2, [decisions.md](decisions.md#reading-the-key-or-the-token-p2-122)), but that is a pattern check, not a wall. Whether the agent's own permission prompts cover such a write depends on its mode [TO VERIFY per mode]. Issue [#331](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/331) stays open for that remainder; its original text predates the signed answers. Design: [P2-118](design/P2-118-answer-proof.md).
2. **Windows file modes.** `mode: 0o600` is ignored on Windows; the data home relies on the ACL it inherits. `zenarch doctor` now reads that ACL by SID with tools that ship with Windows (`icacls /save`, `whoami /user`) and warns when a user or group other than you, SYSTEM and Administrators may read it (P2-120, `src/core/home-acl.ts`). It only warns and never changes the ACL; the human fixes it. Whether a default profile folder passes on every Windows edition is [TO VERIFY]. Issue [#332](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/332) is closed as completed (the doctor warning shipped, P2-120); the [TO VERIFY] above is what remains.
3. **Plugins in process.** Until the board answers Q1, a plugin runs in the ZenArch process unless isolated by flag, so its declared permissions are a promise, not a wall.
4. **Redaction is pattern based.** `src/sensors/secrets.mjs` finds known key shapes; an unknown shape passes. The send gate's S3 rule depends on it.
5. **The cookie lasts 7 days, renewed while the cockpit is open** (`Max-Age=604800`). Anyone who copies a fresh browser profile gets the server until the token changes. `zenarch token rotate` makes a new token, refuses every old cookie at once and writes an audit line `token.rotate`; the open cockpit says in words that it was refused. Issue [#333](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/333) (P2-121) is closed as completed; the 7-day cookie and `token rotate` are the shipped answer, and the copied-profile risk above is the accepted remainder.
6. **Fail-open hooks** trade safety for availability: a broken decision hook means the native prompt, never an automatic "allow".
7. **Outside review** has not happened; it comes before 1.0 (board question Q6, answered 15/12/2026).
