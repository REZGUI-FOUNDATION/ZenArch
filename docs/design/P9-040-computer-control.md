# P9-040: browser and computer control under the policy engine

Task [P9-040](../../tasks/phase-9.md), milestone M9-C. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q18 is answered A by the board's standing answer of 15/12/2026.

## Problem
Agent tools now drive a browser or a desktop through their own tools (for example a browser extension or a computer-use tool, exposed to the agent as tool calls). ZenArch must not build its own screen driver (rule 7) and must never read the screen (rule 13). What it can do is see each of these tool calls before it runs, through the same hooks as any other call, and give it a risk level.

## Options (Q18)
| Option | Verdict |
|---|---|
| A. L4 for typing a password or payment details and changing account security; L3 for payments, purchases, sending messages and submitting personal data | **Recommended, taken** |
| B. Everything except reading is L3 | Too many cards: the human stops reading them |
| C. Only the agent tool's own rules | Leaves godmode with no floor |

## Recommendation
1. **One table, beside the policy engine.** A pure, zero-dependency module `src/sensors/computer-levels.mjs` maps a tool call of the browser and computer family to `{ level, kind, why }`, in the shape of `classify` in `src/sensors/risk.mjs` (P2-021). Today `classify` gives every `mcp__` tool L2; P9-043 makes it ask `classifyComputer` first for the tools in its table. It never decides alone and is never a plugin.
2. **Which tools.** The table lists tool names and their input fields. Each tool joins only after its name and input are checked in its own documentation, as the deny list does for sign-in files [TO VERIFY: the tool names and inputs of each browser and computer-use tool, and whether their calls reach `PreToolUse` like other tools; the hooks page says `PreToolUse` runs before every tool call, MCP tools included, https://code.claude.com/docs/en/hooks].
3. **Levels.**

| Action | Level | Kind (`ACTION_KINDS`) |
|---|---|---|
| Read a page, its text or a screenshot taken by the tool; list tabs | L0 | `read` |
| Open a page, scroll, switch tab | L1 | `fetch-web` |
| Click, type, choose, drag, download, upload, run page script | L2 | `call-mcp-tool` |
| Submit a form or send a message, on any host (the tool names the action) | L3 | `send-message` |
| Any click, type or submit on a host the human marked as payments | L3 | `spend` |
| Type text that the secret scanner (`secrets.mjs`) flags, or a 13 to 19 digit number that passes the Luhn check; any action on an account security host the human marked | L4 | `change-security-settings` |
| A call the table does not know | L2 | `call-mcp-tool` |

4. **What ZenArch sees.** Only the tool's input: the action, the URL or app, the text to type, the target named by the tool. It never reads the screen or the page. So it cannot know that a field is a password field. It catches the secret or card in the text, treats every submit as L3 since it may carry personal data, and the human's host list catches payments and account pages. This limit is stated on the settings page.
5. **The card** (P9-044) shows the page host or the app, the action and the text to type (masked when it is S3), before approval.
6. **godmode.** L4 is refused in both modes. L3 asks in both modes: the board answer 3 of P2-030 keeps `spend` asking in godmode; this design asks the policy run to add the browser L3 kinds to that list (P9-043).
7. **The host list.** A control document `computer.json`: `{ v: 1, payments: [...], security: [...] }` (host names), human source only, audited `computer.change`. It starts empty.

## Files and contracts
| File | Change |
|---|---|
| `src/sensors/computer-levels.mjs` and `.d.mts` (new) | pure `classifyComputer(tool, input, hosts) -> { level, kind, why } \| undefined` |
| `src/core/computer.ts` (new) | `readHosts(home)`, `changeHosts(home, source, change)` |
| policy engine (P2-032) | calls `classifyComputer` for the listed tools (P9-043) |

## Limits
- A tool not in the table is L2, never lower.
- A script run inside the page is L2 at least, and L3 on a marked host.
- A tool that submits by a key press rather than a named submit action is seen as typing (L2) [TO VERIFY per tool].
- The table reads at most 4 KiB of typed text; longer text is L2 and is scanned in its first 4 KiB only.

## Tests
- A fixture of tool calls, one per row of the level table, gets its level.
- A typed card number and a typed key are L4 in normal mode and in godmode.
- An unknown tool and an unknown action are L2.
- An agent-source change of `computer.json` is refused.

## Split
P9-041 (the table), P9-047 (the host list), P9-042 (decision hook), P9-043 (into the engine), P9-044 (card), then P9-045 (test) and P9-046 (docs).
