# P6-125: connect first (0.2.3)

Board decision, 17/12/2026, after the first outside user tried ZenArch. Without a model ZenArch is a sword without a rider: the person leaves. So connecting a model is the first screen and the part that must never be hard.

**Who it is for.** Someone young, not technical, easily bored, who gives a tool about a minute. Every step below is judged by that: one thing at a time, one click, a result they can see.

## What the first user hit
| Problem | Cause |
|---|---|
| Linking a local gateway was hard | Address and key typed by hand, then test, pick a model, switch on, save: five separate acts |
| No automatic model | A plain list, cut at 500 ids, no suggestion |
| The model did not know it was in ZenArch | The only system line was about the reply language |
| The chat covered the page | A sticky box with a log up to half the screen and no way to shrink it |
| No sign that it works | The test reads the model list and never tries a chat |
| No repair or restart command | `doctor` only checks; repair lives in the Health page only |

## 1. Find (P6-126)
The server looks for gateways by itself when the connect screen opens. Nobody types an address.

- It asks a fixed list of loopback addresses, all at once, `GET /v1/models`, with a limit of 5 s each: a closed port refuses at once, and a gateway that is there but slow must not look absent. No other host, no port scan.
- Known places: FreeLLMAPI `31415` (desktop app) and `3001` (its documented default), OmniRoute `20128`, Ollama `11434`, LM Studio `1234`. Saved gateways are added to the list.
- **A key is never sent to an address that was only discovered.** A saved key goes to the saved endpoint of its own gateway, as today. Another program may sit on a known port.
- A port alone proves nothing: the kind is confirmed by a second sign in the answer where there is one. If not, the row says "a gateway on port N".

| State | Meaning | Dot |
|---|---|---|
| `ready` | Answered with a model list | green |
| `needs-key` | Answered 401 or 403 | ochre, with the words "needs a key" |
| `error` | Answered, but not as a gateway should, or has no model | red |
| `absent` | Nothing there | grey |

A dot never stands alone: a short word is always next to it.

## 2. Automatic model (P6-127)
- **Automatic is the default.** If the gateway lists its own automatic route, ZenArch uses it. Known ids: `auto`, `auto:fast`, `auto:smart`, `fusion` (FreeLLMAPI); `auto` and the `auto/...` family (OmniRoute). Only ids the gateway really lists are shown.
- These routes come first, in their own group with plain names. `fusion` (several models answer, one merges) is offered and marked slower; it is never the default.
- A gateway without such a route (Ollama, LM Studio): the last model that worked, or the first chat model. Embedding, image and speech ids are skipped.
- The list is not cut at 500 any more, and it can be searched.

## 3. The handshake (P6-128)
`POST /api/assistant/connect` streams its steps, so the screen moves at once: reach, key, model, hello, check.

1. **Reach** the gateway and read its models.
2. **Key**, only if it asks for one.
3. **Model**: the automatic choice of part 2.
4. **Hello**: a real chat request. It must answer. If the model fails, up to two others are tried.
5. Only now are the settings saved and the local model switched on. A failure leaves what was there before.

Then two messages arrive in the chat:
- **First, a greeting written by the model**, in the language of the screen: who it is, where it runs, one thing to try.
- **Second, the check.** ZenArch runs its own checks (gateway, model, sensors, server, disk) and posts the result. The result is made by code and signed "ZenArch", never by the model: a model must not be able to say "all is well" when it is not. The model may add one sentence on what to do next.

Both come once per gateway, not at every start.

## 4. The assistant skill (P6-130, P6-131, P6-137)
One skill, `assets/assistant/`, tells any model what ZenArch is and how to work through it.

- `SKILL.md`: the short core, always sent: name, place, what it can and cannot do, how to speak to a person who is not technical. Short enough for a small model.
- `topics/*.md`: connect, sessions, decisions, tasks, modes, repair, phone, privacy. Only the topic of the question is added.
- **Tools, where the model supports them:** the read-only tools that the MCP server already has, plus `zenarch_help` for a topic. At most four rounds for one reply.
- **Actions are buttons.** The model may suggest one from a closed list (open a page, run the check, repair, restart, connect Claude Code). Only the person's click runs it, through the same routes and the policy engine.
- A model without tools gets a short digest instead: counts only, no names, no paths.
- Everything passes the send gate with the destination `local-model`, because a local gateway may forward to a remote provider.
- The same skill ships with the plugin for Claude Code, and as a file that other agents can read.

## 5. Stay connected (P6-129, P6-132)
- The limit is on **silence** (60 seconds with nothing received; 180 before the first word, for a model that is still loading), not on the whole reply. A Stop button ends a reply.
- A light check of the active gateway while a page is open. Three tries with short waits, then the screen says so.
- **Another gateway never takes over silently** (rule 5). If a second saved gateway works, one card asks "Go on with X?". "Always" is offered there and can be turned off.
- Each error has a code, a plain sentence and one button that fixes it: key refused, gateway closed, model gone, quota used up, too slow.

## 6. Commands (P6-133)
- `zenarch restart`: stops and starts the server; open pages come back by themselves.
- `zenarch repair`: shows what is wrong and what it would do; `--yes` does it, through the existing repair engine, its levels and its audit.
- Both are also buttons on the Health page.

## 7. Screens (P6-134, P6-135, P6-136)
Built only after the board has seen the drawing (R-40).
- **Connect** is the first screen until something is connected, and always one click away.
- **Chat has three sizes:** a floating button, a side panel, the full page. The last size is remembered. It never covers the page unless asked.

## Limits that stay
Loopback only. No key is read from another program's files. Nothing is sent to a gateway before the person clicks it: finding is automatic, choosing is theirs. Claude Code's settings and `ANTHROPIC_BASE_URL` are never touched.

## Sources
Read 17/12/2026: the FreeLLMAPI repository and API page (https://github.com/tashfeenahmed/freellmapi), the OmniRoute repository and its Auto Combo page (https://github.com/diegosouzapw/OmniRoute). Seen as search extracts, not the full pages: the builder checks each id against a live `GET /v1/models` before relying on it [TO VERIFY].
