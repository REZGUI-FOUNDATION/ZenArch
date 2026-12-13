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

## Use it
1. Start your gateway and note its address, for example `http://127.0.0.1:11434/v1`. ZenArch adds `/v1` if you leave it out.
2. Run `zenarch` and open the start URL it prints.
3. On first entry, the welcome card asks you to choose your assistant. Pick **Local model gateway**. You can change this later in Settings.
4. In the local model card: type the endpoint and, if your gateway needs one, the key. Press **Test connection**: ZenArch asks the gateway for its model list (`GET /v1/models`).
5. Pick a model, tick **Use a local model**, and press **Save**. The key field empties; the page only shows that a key is saved.
6. In the command bar, choose the **Local model** target and type. The reply streams in as it arrives (`POST /v1/chat/completions` with `stream: true`; a gateway that ignores streaming still works).

Each target keeps its own conversation. The local one lives in `chat/_local/` in the ZenArch home. ZenArch sends the gateway the last 20 messages of it (at most 24000 characters), with no system prompt. One reply runs at a time.

## Errors you may see
- **"the endpoint must be http on 127.0.0.1, ::1 or localhost"**: ZenArch only talks to a gateway on your own computer.
- **"HTTP 401"** on Test connection: the gateway refused the key.
- **"could not reach the gateway"**: the gateway is not running, or the port is wrong.
- **"the gateway answered with a redirect, which is refused"**: point the endpoint at the final address.

## For testers
`npm run acceptance` includes `test/acceptance-local-model.test.ts`: a tiny OpenAI-compatible server written in the test plays the gateway, and the test checks the whole flow, and that the key never appears in a response, a log or any other file of the home.
