import assert from "node:assert/strict";
import { test } from "node:test";
import { answerDecision, effectOf, MESSAGE_MAX, parseDecisions, project, secondsLeft, shortInput } from "../ui/src/lib/decisions.ts";
import { INITIAL, reduce } from "../ui/src/lib/stream.ts";

const row = { id: "a", ts: "2026-12-15T03:00:00.000Z", expires: "2026-12-15T03:00:25.000Z", tool_name: "Bash", tool_input: { command: "npm  test\n --x", description: "run" }, session_id: "s1234567890", cwd: "D:\\work\\zen" };

test("a decisions event parses to cards; bad rows are skipped, a bad body is refused", () => {
  const [d] = parseDecisions(JSON.stringify({ pending: [row, { id: 1 }, null] }))!;
  assert.deepEqual(d, { id: "a", ts: row.ts, expires: row.expires, tool: "Bash", input: "npm test --x", session: "s1234567890", cwd: row.cwd });
  assert.equal(parseDecisions("{}"), undefined);
  assert.equal(parseDecisions("nope"), undefined);
});

test("the short input picks the field a person judges by, else compact JSON, always capped", () => {
  assert.equal(shortInput({ file_path: "/a/b.ts", content: "x" }), "/a/b.ts");
  assert.equal(shortInput({ url: "https://example.com" }), "https://example.com");
  assert.equal(shortInput({ a: 1 }), '{"a":1}');
  assert.equal(shortInput(null), "");
  assert.equal(shortInput({ command: "y".repeat(500) }).length, 160);
});

test("time left counts down to zero; the project is the folder's last part", () => {
  const d = parseDecisions(JSON.stringify({ pending: [row] }))![0]!;
  assert.equal(secondsLeft(d, Date.parse(row.ts)), 25);
  assert.equal(secondsLeft(d, Date.parse(row.ts) + 24_100), 1);
  assert.equal(secondsLeft(d, Date.parse(row.expires) + 1), 0);
  assert.equal(project(d.cwd), "zen");
  assert.equal(project("/home/u/app/"), "app");
  assert.equal(project(undefined), undefined);
});

test("the live state keeps the latest decisions list", () => {
  const list = parseDecisions(JSON.stringify({ pending: [row] }))!;
  assert.deepEqual(reduce(INITIAL, { type: "decisions", decisions: list }).decisions, list);
});

test("answer: posts the id and behavior; a refusal returns the server's reason", async () => {
  let sent: RequestInit | undefined;
  const ok = await answerDecision("a", "allow", undefined, (async (_u: unknown, init?: RequestInit) => { sent = init; return new Response("{}", { status: 200 }); }) as typeof fetch);
  assert.deepEqual(ok, { ok: true });
  assert.equal(sent?.body, JSON.stringify({ id: "a", behavior: "allow" }));
  const gone = await answerDecision("a", "deny", undefined, (async () => new Response(JSON.stringify({ error: "expired" }), { status: 410 })) as typeof fetch);
  assert.deepEqual(gone, { ok: false, why: "expired" });
  const down = await answerDecision("a", "deny", undefined, (async () => { throw new Error("x"); }) as typeof fetch);
  assert.deepEqual(down, { ok: false, why: "network" });
});

test("a sitrep message or a reconnect keeps the decisions list (only a decisions event replaces it)", () => {
  const list = parseDecisions(JSON.stringify({ pending: [row] }))!;
  const sitrep = { from: "a", to: "b", sessions: [], autoRuns: [], contacts: [], needsYou: [], agents: [], quota: { recorded: false, why: "t" } } as never;
  let s = reduce(INITIAL, { type: "decisions", decisions: list });
  s = reduce(s, { type: "message", id: 1, sitrep, at: 1 });
  assert.deepEqual(s.decisions, list);
  s = reduce(s, { type: "open" });
  assert.deepEqual(s.decisions, list);
});

test("a deny carries its trimmed message; the limit matches the server's", async () => {
  let sent: RequestInit | undefined;
  await answerDecision("a", "deny", "use the script", (async (_u: unknown, init?: RequestInit) => { sent = init; return new Response("{}", { status: 200 }); }) as typeof fetch);
  assert.equal(sent?.body, JSON.stringify({ id: "a", behavior: "deny", message: "use the script" }));
  assert.equal(MESSAGE_MAX, 500);
});

test("the effect comes from a fixed table by tool name; MCP tools name their server", () => {
  assert.deepEqual(effectOf("Bash"), { key: "effect.shell", vars: {} });
  assert.deepEqual(effectOf("Write"), { key: "effect.write", vars: {} });
  assert.deepEqual(effectOf("MultiEdit"), { key: "effect.edit", vars: {} });
  assert.deepEqual(effectOf("mcp__github__create_issue"), { key: "effect.mcp", vars: { server: "github", tool: "create_issue" } });
  assert.deepEqual(effectOf("Task"), { key: "effect.other", vars: { tool: "Task" } });
  const [d] = parseDecisions(JSON.stringify({ pending: [{ ...row, permission_mode: "acceptEdits" }] }))!;
  assert.equal(d?.mode, "acceptEdits");
});
