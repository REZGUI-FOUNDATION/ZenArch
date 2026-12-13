# Chat with a local model gateway

ZenArch can chat with a model through an OpenAI-compatible gateway that **you** run on your own computer. This lets you try the cockpit with free or local models, without a Claude subscription. Board amendment of 13/12/2026 to AGENTS.md rule 4 (issue #132).

Examples of such gateways, none of them official or endorsed: FreeLLMAPI, OmniRoute, Ollama, LM Studio.

## The limits
- **Loopback only.** The endpoint must be `127.0.0.1`, `::1` or `localhost`. Any other host is refused, and redirects are refused.
- **Off by default.** Nothing is sent to the gateway until you turn the local model on.
- **Your key stays home.** If your gateway needs a key, ZenArch keeps it in `local-model.key` in the ZenArch home folder, alone, owner-only on POSIX (`0600`; on Windows see [PRIVACY.md](../PRIVACY.md)). It is never logged, never written to the journal or the audit log, and never sent back to the browser: the page only learns whether a key is saved.
- **The browser never talks to the gateway.** The page talks to ZenArch on `127.0.0.1:3700`; the ZenArch server calls the gateway. The page's Content Security Policy is unchanged.
- **Claude Code is untouched.** ZenArch never changes Claude Code's settings or `ANTHROPIC_BASE_URL`, and never rotates accounts.

## Files
- `assistant.json`: your first-run choice (Claude Code session or local model), and the gateway endpoint, model and on/off switch. No secret.
- `local-model.key`: the key, if you saved one.

[TO COMPLETE] Settings card, chat target picker and first-run steps (next pull requests of #132).
