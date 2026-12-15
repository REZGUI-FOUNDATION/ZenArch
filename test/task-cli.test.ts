import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { readTasks } from "../src/core/tasks.ts";
import { runTask } from "../src/cli/task.ts";

const at = new Date("2026-12-15T10:00:00Z");
function io() {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s) }, out, err };
}
const fresh = () => mkdtempSync(path.join(tmpdir(), "zen-task-cli-"));
const allowCli = (home: string) => saveAutonomy(home, { kind: "human" }, [{ agent: "cli", kind: "call-mcp-tool", decision: "allow" }], at);
const auditActions = (home: string) =>
  readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; actor: string })).filter((l) => l.action.startsWith("action."));

test("a CLI write is an agent request: with no rule the policy asks and nothing is written", async () => {
  const home = fresh();
  const r = io();
  assert.equal(await runTask(["add", "Write the docs", "--home", home], r.io, () => at), 1);
  assert.match(r.err.join("\n"), /policy asks the human/);
  assert.equal(readTasks(home).tasks.length, 0);
  assert.deepEqual(auditActions(home).map((l) => [l.action, l.actor]), [["action.ask", "agent:cli"]]);
});

test("with the agent cli allowed: add, move and list", async () => {
  const home = fresh();
  allowCli(home);
  const a = io();
  assert.equal(await runTask(["add", "Write the docs", "--goal", "Two pages", "--ready", "--home", home], a.io, () => at), 0);
  const task = readTasks(home).tasks[0]!;
  assert.deepEqual([task.title, task.goal, task.status, task.createdBy], ["Write the docs", "Two pages", "ready", { kind: "agent", id: "cli" }]);
  const m = io();
  assert.equal(await runTask(["move", task.id, "doing", "--home", home], m.io, () => at), 0);
  assert.equal(readTasks(home).tasks[0]?.status, "doing");
  const l = io();
  assert.equal(await runTask(["list", "--home", home], l.io), 0);
  assert.match(l.out.join("\n"), new RegExp(`${task.id}\\s+doing\\s+Write the docs`));
  const j = io();
  assert.equal(await runTask(["list", "--json", "--home", home], j.io), 0);
  assert.equal((JSON.parse(j.out.join("")) as unknown[]).length, 1);
});

test("the done gate still holds for a move from the CLI", async () => {
  const home = fresh();
  allowCli(home);
  await runTask(["add", "Ship it", "--home", home], io().io, () => at);
  const id = readTasks(home).tasks[0]!.id;
  const r = io();
  assert.equal(await runTask(["move", id, "done", "--home", home], r.io, () => at), 1);
  assert.match(r.err.join("\n"), /^Failed: no evidence/);
});

test("bad usage and bad values are refused", async () => {
  const home = fresh();
  for (const args of [[], ["add"], ["add", "x", "--force"], ["move", "t-0123abcd"], ["remove", "t-0123abcd"], ["list", "extra"]]) {
    const r = io();
    assert.equal(await runTask([...args, "--home", home], r.io), 2, args.join(" "));
  }
  const r = io();
  assert.equal(await runTask(["move", "t-nope", "doing", "--home", home], r.io), 1);
  assert.match(r.err.join("\n"), /^Refused: the target is a task id/);
});
