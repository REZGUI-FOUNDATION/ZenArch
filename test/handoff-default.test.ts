// P3-036 (board answer Q5): a hand-off goes to a new session by default; a live session only when the human picks it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkEnvelope } from "../src/core/actions.ts";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { writeLink } from "../src/core/chat.ts";
import { activeDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { saveFolder } from "../src/core/launch.ts";
import type { LaunchPlan } from "../src/core/launch.ts";
import { requestAction } from "../src/core/request-action.ts";
import { createTask } from "../src/core/tasks.ts";
import { handoffHandlerWithLaunch } from "../src/server/handoff-launch.ts";

const human = { kind: "human" } as const;
const agent = { kind: "agent", id: "planner" } as const;
const at = new Date("2026-12-15T10:00:00Z");

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-handoff-default-"));
  const folder = path.join(home, "work");
  mkdirSync(folder);
  saveFolder(home, folder);
  saveAutonomy(home, human, [{ agent: "planner", kind: "call-mcp-tool", decision: "allow" }], at);
  writeLink(home, { sessionId: "live-1", pid: process.pid, cwd: folder, startedAt: at.toISOString() });
  setLeadMark(home, human, "session:live-1", true, at);
  const task = createTask(home, human, { title: "Write the docs", project: folder }, {}, at);
  const plans: LaunchPlan[] = [];
  const handlers = { "task.handoff": handoffHandlerWithLaunch({ platform: "linux", detect: () => "xterm", start: async (p) => void plans.push(p), pluginReady: () => true }) };
  return { home, task, plans, handlers };
}

test("with no `to`, the hand-off is a new session", () => {
  const r = checkEnvelope({ kind: "task.handoff", target: "t-0123abcd", source: human });
  assert.ok(!("error" in r));
  assert.deepEqual(r.params, { to: "new" });
});

test("the default opens a new session, even when a marked lead is live", async () => {
  const { home, task, plans, handlers } = setup();
  const out = await requestAction({ kind: "task.handoff", target: task.id, source: human }, { home, now: at, handlers });
  assert.equal(out.outcome, "done");
  assert.equal(plans.length, 1);
  assert.equal(activeDelegation(home, task.id)?.via, "launch");
});

test("an agent may not pick a live session; it may ask for a new one", async () => {
  const { home, task, plans, handlers } = setup();
  const live = await requestAction({ kind: "task.handoff", target: task.id, params: { to: "live", session: "live-1" }, source: agent }, { home, now: at, handlers });
  assert.deepEqual([live.outcome, "why" in live ? live.why : ""], ["failed", "only the human hands a task to a live session; ask for a new session instead"]);
  assert.equal(activeDelegation(home, task.id), undefined);
  const fresh = await requestAction({ kind: "task.handoff", target: task.id, source: agent }, { home, now: at, handlers });
  assert.equal(fresh.outcome, "done");
  assert.equal(plans.length, 1);
});

test("the human may pick the live marked session", async () => {
  const { home, task, handlers } = setup();
  const out = await requestAction({ kind: "task.handoff", target: task.id, params: { to: "live", session: "live-1" }, source: human }, { home, now: at, handlers });
  assert.equal(out.outcome, "done");
  assert.equal(activeDelegation(home, task.id)?.via, "channel");
});
