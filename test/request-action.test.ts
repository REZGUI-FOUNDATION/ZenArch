import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { EventBus } from "../src/core/events.ts";
import { ACTION_REQUEST, requestAction } from "../src/core/request-action.ts";
import { readTasks } from "../src/core/tasks.ts";

const human = { kind: "human" } as const;
const agent = { kind: "agent", id: "session:abc" } as const;
const at = new Date("2026-12-15T10:00:00Z");
const fresh = () => mkdtempSync(path.join(tmpdir(), "zen-action-"));
const lines = (home: string) =>
  readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; actor: string; detail: Record<string, unknown> }));
const actions = (home: string) => lines(home).map((l) => l.action).filter((a) => a.startsWith("action."));

test("the human's action passes the engine, is audited, then runs", async () => {
  const home = fresh();
  const out = await requestAction({ kind: "task.create", params: { title: "Write the docs" }, source: human }, { home, now: at });
  assert.equal(out.outcome, "done");
  assert.equal(readTasks(home).tasks.length, 1);
  const line = lines(home).find((l) => l.action === "action.allow");
  assert.equal(line?.actor, "human");
  assert.equal(line?.detail["kind"], "task.create");
  assert.equal(typeof line?.detail["rule"], "string");
});

test("an agent's action with no rule asks and writes only its audit line", async () => {
  const home = fresh();
  const out = await requestAction({ kind: "task.create", params: { title: "From an agent" }, source: agent }, { home, now: at });
  assert.equal(out.outcome, "asks");
  assert.equal(readTasks(home).tasks.length, 0);
  assert.deepEqual(actions(home), ["action.ask"]);
});

test("an autonomy rule lets the agent's action run", async () => {
  const home = fresh();
  saveAutonomy(home, human, [{ agent: "session:abc", kind: "call-mcp-tool", decision: "allow" }], at);
  const out = await requestAction({ kind: "task.create", params: { title: "Allowed" }, source: agent }, { home, now: at });
  assert.equal(out.outcome, "done");
  assert.match(out.rule, /^autonomy:0$/);
  assert.equal(readTasks(home).tasks[0]?.createdBy.kind, "agent");
});

test("bad parameters are refused before the bus and audited with the rule params", async () => {
  const home = fresh();
  let asked = 0;
  const bus = new EventBus();
  bus.guard(ACTION_REQUEST, () => { asked += 1; return undefined; });
  const out = await requestAction({ kind: "task.create", params: { title: "x", run: "rm -rf /" }, source: human }, { home, bus, now: at });
  assert.deepEqual([out.outcome, out.rule], ["refused", "params"]);
  assert.equal(asked, 0);
  assert.deepEqual(actions(home), ["action.deny"]);
});

test("a bus guard can refuse; the handler never runs", async () => {
  const home = fresh();
  const bus = new EventBus();
  bus.guard(ACTION_REQUEST, (p) => (p.kind === "task.create" ? { refuse: "the plugin says no" } : undefined));
  const out = await requestAction({ kind: "task.create", params: { title: "x" }, source: human }, { home, bus, now: at });
  assert.deepEqual([out.outcome, out.rule], ["refused", "guard"]);
  assert.equal(readTasks(home).tasks.length, 0);
});

test("a throwing guard refuses (fails closed)", async () => {
  const home = fresh();
  const bus = new EventBus();
  bus.guard(ACTION_REQUEST, () => { throw new Error("boom"); });
  const out = await requestAction({ kind: "task.create", params: { title: "x" }, source: human }, { home, bus, now: at });
  assert.deepEqual([out.outcome, out.rule], ["refused", "error"]);
});

test("damaged policy settings refuse", async () => {
  const home = fresh();
  mkdirSync(path.join(home, "control"), { recursive: true });
  writeFileSync(path.join(home, "control", "deny.json"), "{not json");
  const out = await requestAction({ kind: "task.create", params: { title: "x" }, source: human }, { home, now: at });
  assert.deepEqual([out.outcome, out.rule], ["refused", "settings"]);
  assert.equal(readTasks(home).tasks.length, 0);
});

test("a kind with no handler yet is refused and audited", async () => {
  const home = fresh();
  const out = await requestAction({ kind: "task.ask", target: "t-0123abcd", params: { question: "Which branch?" }, source: human }, { home, now: at, handlers: {} });
  assert.deepEqual([out.outcome, out.rule], ["refused", "no-handler"]);
  assert.deepEqual(actions(home), ["action.deny"]);
});

test("a handler that fails is audited after the allow", async () => {
  const home = fresh();
  const out = await requestAction({ kind: "task.move", target: "t-0123abcd", params: { status: "doing" }, source: human }, { home, now: at });
  assert.equal(out.outcome, "failed");
  assert.deepEqual(actions(home), ["action.allow", "action.fail"]);
});

test("locks: the agent takes and releases its own lock", async () => {
  const home = fresh();
  saveAutonomy(home, human, [{ agent: "session:abc", kind: "call-mcp-tool", decision: "allow" }], at);
  const file = path.join(home, "work", "a.ts");
  const take = await requestAction({ kind: "lock.take", target: file, source: agent }, { home, now: at });
  assert.equal(take.outcome, "done");
  const twice = await requestAction({ kind: "lock.take", target: file, source: agent }, { home, now: at });
  assert.equal(twice.outcome, "done");
  const human_ = await requestAction({ kind: "lock.take", target: file, source: human }, { home, now: at });
  assert.deepEqual([human_.outcome, "why" in human_ ? human_.why : ""], ["failed", "another session holds this file"]);
  const release = await requestAction({ kind: "lock.release", target: file, source: agent }, { home, now: at });
  assert.equal(release.outcome, "done");
});
