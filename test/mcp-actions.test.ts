import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { readTasks } from "../src/core/tasks.ts";
import { handleAction, handleMessage } from "../src/mcp/protocol.ts";
import { serveStdio } from "../src/mcp/stdio.ts";
import { makeTools } from "../src/mcp/tools.ts";

type Reply = { id: number; result?: { isError?: boolean; tools?: { name: string }[]; content: { text: string }[] }; error?: { code: number; message: string } };
const S = "s1";
const fresh = () => mkdtempSync(path.join(tmpdir(), "zen-mcp-act-"));
const call = (id: number, name: string, args: object) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const names = (set: ReturnType<typeof makeTools>) => ((handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, set) as Reply).result?.tools ?? []).map((t) => t.name);
const allow = (home: string, decision: "allow" | "deny" = "allow") => saveAutonomy(home, { kind: "human" }, [{ agent: S, kind: "call-mcp-tool", decision }]);
const audit = (home: string) =>
  readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; actor: string })).filter((l) => l.action.startsWith("action."));

test("write tools are absent without a session and present with one", async () => {
  const home = fresh();
  const plain = makeTools(home, "9.9.9");
  assert.ok(!names(plain).some((n) => n.startsWith("zenarch_task_") || n.startsWith("zenarch_lock_")));
  assert.equal(await handleAction(call(2, "zenarch_task_create", { title: "x" }), plain), undefined);
  const chan = makeTools(home, "9.9.9", S);
  for (const n of ["zenarch_task_create", "zenarch_task_edit", "zenarch_task_move", "zenarch_lock_take", "zenarch_lock_release"]) assert.ok(names(chan).includes(n), n);
});

test("with no rule the policy asks: the tool says so and nothing is written", async () => {
  const home = fresh();
  const r = (await handleAction(call(2, "zenarch_task_create", { title: "From the lead" }), makeTools(home, "9.9.9", S))) as Reply;
  assert.equal(r.result?.isError, true);
  assert.match(r.result?.content[0]?.text ?? "", /not run: ZenArch's policy asks the human/);
  assert.equal(readTasks(home).tasks.length, 0);
  assert.deepEqual(audit(home).map((l) => [l.action, l.actor]), [["action.ask", `agent:${S}`]]);
});

test("M3-D: a denied tool call returns the reason and writes only its audit line", async () => {
  const home = fresh();
  allow(home, "deny");
  const r = (await handleAction(call(2, "zenarch_task_create", { title: "x" }), makeTools(home, "9.9.9", S))) as Reply;
  assert.equal(r.result?.isError, true);
  assert.match(r.result?.content[0]?.text ?? "", /refused \(autonomy:0\): Refused/);
  assert.equal(readTasks(home).tasks.length, 0);
  assert.deepEqual(audit(home).map((l) => l.action), ["action.deny"]);
});

test("an allowed agent creates and moves a task; the source is its session", async () => {
  const home = fresh();
  allow(home);
  const set = makeTools(home, "9.9.9", S);
  const r = (await handleAction(call(2, "zenarch_task_create", { title: "Write docs", status: "ready" }), set)) as Reply;
  assert.match(r.result?.content[0]?.text ?? "", /^Done: t-[0-9a-f]{8} is ready\.$/);
  const task = readTasks(home).tasks[0]!;
  assert.deepEqual(task.createdBy, { kind: "agent", id: S });
  const m = (await handleAction(call(3, "zenarch_task_move", { task: task.id, status: "doing" }), set)) as Reply;
  assert.equal(m.result?.content[0]?.text, `Done: ${task.id} is doing.`);
  const bad = (await handleAction(call(4, "zenarch_task_move", { task: task.id, status: "doing", force: true }), set)) as Reply;
  assert.equal(bad.error?.code, -32602);
});

test("over stdio the write tool is answered in order with the read tools", async () => {
  const home = fresh();
  allow(home);
  const input = new PassThrough();
  const output = new PassThrough();
  let out = "";
  output.on("data", (d: Buffer) => (out += d.toString()));
  const done = serveStdio(makeTools(home, "9.9.9", S), input, output);
  input.write(JSON.stringify(call(8, "zenarch_lock_take", { path: path.join(home, "w", "a.ts") })) + "\n");
  input.write(JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }) + "\n");
  input.end();
  await done;
  const replies = out.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Reply);
  assert.deepEqual(replies.map((x) => x.id), [8, 9]);
  assert.equal(replies[0]?.result?.content[0]?.text, "Done.");
});
