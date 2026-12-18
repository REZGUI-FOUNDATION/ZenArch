// P6-163: what headless Claude is doing now, from its stream-json lines to the line under the chat's moving mark.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { activityOf, targetOf } from "../src/core/claude-activity.ts";
import { ALIVE_MS, claudeChatRoute, liveActivity } from "../src/server/claude-chat-route.ts";
import { startServer } from "../src/server/http.ts";
import { parseLocalLine } from "../ui/src/lib/assistant.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { parseActivity, quietKey, THINKING, toolLine, workLine } from "../ui/src/lib/work-status.ts";

const line = (v: unknown): string => JSON.stringify(v);
const tool = (name: string, input: unknown, parent: string | null = null): string => line({ type: "assistant", message: { content: [{ type: "tool_use", name, input }] }, parent_tool_use_id: parent });

test("activity: thinking, writing, a tool with one short word, a helper; never a command", () => {
  assert.deepEqual(activityOf(line({ type: "system", subtype: "init", session_id: "s" })), { kind: "thinking" });
  assert.deepEqual(activityOf(line({ type: "user", message: { content: [{ type: "tool_result" }] } })), { kind: "thinking" });
  assert.deepEqual(activityOf(line({ type: "stream_event", event: { type: "content_block_start", content_block: { type: "thinking" } } })), { kind: "thinking" });
  assert.deepEqual(activityOf(line({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } } })), { kind: "writing" });
  assert.deepEqual(activityOf(tool("Read", { file_path: "C:\\work\\src\\index.ts" })), { kind: "tool", tool: "Read", target: "index.ts" });
  assert.deepEqual(activityOf(tool("Bash", { command: "rm -rf secret-folder" })), { kind: "tool", tool: "Bash" }, "the command itself is never shown");
  assert.deepEqual(activityOf(tool("WebFetch", { url: "https://example.com/a/b?q=1" })), { kind: "tool", tool: "WebFetch", target: "example.com" });
  assert.deepEqual(activityOf(tool("Read", { file_path: "x" }, "toolu_1")), { kind: "helper" });
  assert.equal(activityOf("not json"), undefined);
  assert.equal(activityOf(line({ type: "result", result: "done" })), undefined);
  assert.equal(targetOf({ pattern: "a".repeat(200) })?.length, 60);
});

test("live stream: a new step at once, the same step again only as a sign of life every few seconds", () => {
  const sent: unknown[] = [];
  let now = 1000;
  const live = liveActivity((v) => sent.push(v), () => now);
  live(line({ type: "system", subtype: "init" }));
  live(line({ type: "system", subtype: "init" }));
  live(tool("Read", { file_path: "/a/b.md" }));
  now += ALIVE_MS - 1;
  live("{}");
  now += 2;
  live("{}");
  assert.deepEqual(sent, [{ activity: { kind: "thinking" } }, { activity: { kind: "tool", tool: "Read", target: "b.md" } }, { activity: { kind: "tool", tool: "Read", target: "b.md" } }]);
});

test("route: the chat stream carries activity lines while headless Claude works", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-activity-"));
  const fake = fileURLToPath(new URL("./fixtures/fake-claude.mjs", import.meta.url));
  const s = await startServer({ home, port: 0, token: "tok", routes: [claudeChatRoute(home, { bin: () => ({ program: process.execPath, prefix: [fake] }), env: { ...process.env, FAKE_CLAUDE: "tool" } })] });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    const r = await fetch(`${base}/api/chat/claude`, { method: "POST", headers: { "x-zenarch-token": "tok", origin: base, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify({ text: "hello" }) });
    const events = (await r.text()).trim().split("\n").map((l) => parseLocalLine(l));
    const steps = events.flatMap((e) => (e?.kind === "activity" ? [e.activity.kind === "tool" ? `tool:${e.activity.tool}` : e.activity.kind] : []));
    assert.deepEqual(steps.slice(0, 3), ["thinking", "writing", "tool:Read"]);
    assert.ok(steps.includes("helper"), "a helper's line says a helper works");
    assert.equal(events.at(-1)?.kind, "reply");
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("ui: the line for each step, our own thinking lines in turn, and the quiet words", () => {
  assert.deepEqual(parseActivity({ kind: "tool", tool: "Edit", target: "a.ts" }), { kind: "tool", tool: "Edit", target: "a.ts" });
  assert.equal(parseActivity({ kind: "tool" }), undefined);
  assert.equal(parseActivity({ kind: "other" }), undefined);
  const say = (l: ReturnType<typeof workLine>, lang: "en" | "ar" = "en"): string | undefined => (l === undefined ? undefined : translate(lang, l.key, l.vars));
  assert.equal(say(workLine({ kind: "thinking" }, 0)), "Claude is thinking");
  assert.notEqual(say(workLine({ kind: "thinking" }, 1)), say(workLine({ kind: "thinking" }, 2)));
  assert.equal(say(workLine({ kind: "thinking" }, THINKING.length + 1)), say(workLine({ kind: "thinking" }, 1)), "the lines go round");
  assert.equal(workLine({ kind: "writing" }, 0), undefined, "the words of the reply speak for themselves");
  assert.equal(say(workLine({ kind: "tool", tool: "Read", target: "index.ts" }, 0)), "Claude is reading index.ts");
  assert.equal(say(workLine({ kind: "tool", tool: "Bash" }, 0)), "Claude is running a command");
  assert.equal(say(workLine({ kind: "tool", tool: "ToolSearch" }, 0)), "Claude is picking the right tool", "seen in a live run (18/12/2026)");
  assert.equal(say(workLine({ kind: "tool", tool: "Read", target: "index.ts" }, 0), "ar"), "Claude يقرأ index.ts");
  assert.equal(translate("en", toolLine("mcp__github__list").key, toolLine("mcp__github__list").vars), "Claude is using github");
  assert.equal(quietKey({ kind: "tool", tool: "Bash" }), "work.quiet.tool", "a long command is not a silence");
  assert.equal(quietKey({ kind: "thinking" }), "wait.late");
  assert.equal(quietKey(undefined), "wait.late");
});
