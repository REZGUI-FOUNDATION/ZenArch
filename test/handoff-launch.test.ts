import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { activeDelegation, readDelegations } from "../src/core/delegations.ts";
import { choiceFlags, saveFolder } from "../src/core/launch.ts";
import type { LaunchPlan } from "../src/core/launch.ts";
import { requestAction } from "../src/core/request-action.ts";
import { createTask, readTasks } from "../src/core/tasks.ts";
import { handoffHandlerWithLaunch } from "../src/server/handoff-launch.ts";
import type { HandoffDeps } from "../src/server/handoff-launch.ts";

const human = { kind: "human" } as const;
const at = new Date("2026-12-15T10:00:00Z");
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

function setup(opts: { saved?: boolean; project?: boolean } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "zen-handoff-new-"));
  const folder = path.join(home, "work");
  mkdirSync(folder);
  if (opts.saved !== false) saveFolder(home, folder);
  const task = createTask(home, human, { title: "Write the docs", ...(opts.project === false ? {} : { project: folder }) }, {}, at);
  return { home, folder, task };
}
function deps(over: Partial<HandoffDeps> = {}): { deps: HandoffDeps; plans: LaunchPlan[] } {
  const plans: LaunchPlan[] = [];
  return { plans, deps: { platform: "linux", detect: () => "xterm", start: async (p) => void plans.push(p), pluginReady: () => true, ...over } };
}
const handoff = (home: string, id: string, d: HandoffDeps) =>
  requestAction({ kind: "task.handoff", target: id, params: { to: "new" }, source: human }, { home, now: at, handlers: { "task.handoff": handoffHandlerWithLaunch(d) } });

test("the session id flag is added only for a UUID", () => {
  assert.equal(choiceFlags({ session: "550e8400-e29b-41d4-a716-446655440000" }), " --session-id 550e8400-e29b-41d4-a716-446655440000");
  assert.equal(choiceFlags({ session: "x; rm -rf ~" }), "");
});

test("a new session opens in the task's folder with its own id and the brief as first message", async () => {
  const { home, folder, task } = setup();
  const d = deps();
  const out = await handoff(home, task.id, d.deps);
  assert.equal(out.outcome, "done", "why" in out ? out.why : "");
  const plan = d.plans[0]!;
  assert.equal(plan.cwd, folder);
  const script = readFileSync(plan.args.at(-1)!, "utf8");
  const session = (out as { result: { session: string } }).result.session;
  assert.match(session, UUID);
  assert.ok(script.includes(`--session-id ${session}`), script);
  assert.ok(script.includes(`ZenArch hands you the task ${task.id}. Read its brief in `), script);
  assert.ok(!script.includes(" -p") && !script.includes("--print"), "interactive only");
  assert.ok(readFileSync(path.join(home, "briefs", `${task.id}.md`), "utf8").startsWith("# Task from ZenArch: Write the docs"));
  assert.deepEqual([activeDelegation(home, task.id)?.lead, activeDelegation(home, task.id)?.via], [`session:${session}`, "launch"]);
  assert.equal(readTasks(home).tasks[0]?.status, "doing");
});

test("on Windows the encoded command carries the session id", async () => {
  const { home, task } = setup();
  const d = deps({ platform: "win32", detect: () => "wt" });
  const out = await handoff(home, task.id, d.deps);
  const session = (out as { result: { session: string } }).result.session;
  const enc = d.plans[0]!.args.at(-1)!;
  assert.ok(Buffer.from(enc, "base64").toString("utf16le").includes(`--session-id ${session}`));
});

test("refusals write no delegation: no project, a folder not opened from ZenArch, no terminal", async () => {
  for (const [opts, over, why] of [[{ project: false }, {}, /project folder/], [{ saved: false }, {}, /project folder/], [{}, { detect: () => null }, /no terminal/]] as const) {
    const { home, task } = setup(opts);
    const d = deps(over);
    const out = await handoff(home, task.id, d.deps);
    assert.equal(out.outcome, "failed");
    assert.match("why" in out ? out.why : "", why);
    assert.equal(readDelegations(home).length, 0);
    assert.equal(d.plans.length, 0);
  }
});

test("a terminal that does not start ends the delegation and leaves the task", async () => {
  const { home, task } = setup();
  const out = await handoff(home, task.id, deps({ start: async () => { throw new Error("spawn failed"); } }).deps);
  assert.deepEqual([out.outcome, "why" in out ? out.why : ""], ["failed", "the terminal could not be started"]);
  assert.equal(activeDelegation(home, task.id), undefined);
  assert.equal(readTasks(home).tasks[0]?.status, "inbox");
});
