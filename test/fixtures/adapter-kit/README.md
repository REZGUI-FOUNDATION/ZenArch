# Adapter kit fixtures

Small inputs for `scripts/adapter-kit.mjs` (P6-154). They are **built by hand** from the documented shapes, not recorded from a tool, and each says where its shape comes from. A check that runs on a hand-built input can lift an adapter to `compatible` at most; `verified` needs a dated live check in `docs/verified.json`.

The recorded fixtures stay where their tests keep them: `test/fixtures/status/` (a real Claude Code journal), `test/fixtures/paperclip/` and `test/fixtures/openclaw/` (real replies, private data removed).

| File | Used for | Shape from |
|---|---|---|
| `claude-code-decision.jsonl` | a permission request stays a decision | the `PermissionRequest` hook as `test/decisions-e2e.test.ts` writes it; the recorded journal has none yet |
| `paperclip-states.json` | each status word and the pending approval | the status words in `src/adapters/paperclip/normalize.ts` (Paperclip 2026.1207.0, read 13/12/2026) |
| `openclaw-states.json` | a live run, an archived session, an idle one | the `sessions.list` fields of the recorded OpenClaw reply |
| `rest-bridge-events.json` | the four bridge states and a cut reply | bridge event format v1, `src/core/bridge-event.ts` |
