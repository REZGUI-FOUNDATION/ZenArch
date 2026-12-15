import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { depthOf, readDelegations, startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { setLeadCap } from "../src/core/limits.ts";
import { requestAction } from "../src/core/request-action.ts";
import { createTask, readTasks } from "../src/core/tasks.ts";
import { changeTeam } from "../src/core/teams.ts";
import { approveTree } from "../src/core/tree-approvals.ts";

// P7-004: a lead asks for a child task through requestAction; the policy engine, then the delegation checks.
const human = { kind: "human" as const };
const at = new Date("2026-12-15T10:00:00Z");
const audit = (home: string): string => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

function setup(): { home: string; root: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-delegate-"));
  const root = createTask(home, human, { title: "Ship the blog", project: "/work/blog" }, { status: "ready" }, at).id;
  for (const id of ["session:l1", "session:l2", "session:l3"]) setLeadMark(home, human, id, true, at);
  startDelegation(home, human, { task: root, lead: "session:l1", via: "launch" }, at);
  saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }], at);
  setLeadCap(home, human, 4);
  approveTree(home, human, root, at);
  return { home, root };
}
const ask = (home: string, from: string, parent: string, lead: string) =>
  requestAction({ kind: "task.delegate", target: parent, params: { title: `Part for ${lead}`, goal: "Do a part.", lead }, source: { kind: "agent", id: from } }, { home, now: at });

test("a lead delegates a child task through the policy engine; the child is level 2 in the parent's folder", async () => {
  const { home, root } = setup();
  try {
    const out = await ask(home, "session:l1", root, "session:l2");
    assert.equal(out.outcome, "done");
    const result = (out as { result: { task: string; started: boolean } }).result;
    assert.equal(result.started, true);
    const child = readTasks(home).tasks.find((t) => t.id === result.task)!;
    assert.deepEqual([child.status, child.project, child.assignee, child.createdBy.kind], ["ready", "/work/blog", { kind: "lead", agent: "session:l2" }, "agent"]);
    assert.equal(depthOf(readDelegations(home), result.task), 2);
    assert.match(audit(home), /"action":"action.allow".*"kind":"task.delegate"/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("with no autonomy rule the agent's request asks and writes nothing", async () => {
  const { home, root } = setup();
  try {
    saveAutonomy(home, human, [], at);
    const before = readTasks(home).tasks.length;
    assert.equal((await ask(home, "session:l1", root, "session:l2")).outcome, "asks");
    assert.equal(readTasks(home).tasks.length, before);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an unmarked lead, a lead outside the team, a wrong asker and a full cap are refused and audited", async () => {
  const { home, root } = setup();
  try {
    const failed = async (from: string, lead: string, reason: string) => {
      const out = await ask(home, from, root, lead);
      assert.equal(out.outcome, "failed", reason);
      assert.match((out as { why: string }).why, new RegExp(reason));
    };
    await failed("session:l1", "session:nobody", "not-marked");
    await failed("session:l9", "session:l2", "not-a-lead");
    changeTeam(home, human, { op: "create", name: "Blog", lead: "session:l1", members: ["session:l3"] }, at);
    await failed("session:l1", "session:l2", "not-in-team");
    setLeadCap(home, human, 1);
    await failed("session:l1", "session:l3", "cap");
    assert.equal(readTasks(home).tasks.length, 1, "no child task was written");
    assert.equal(audit(home).match(/"action":"delegation.refused"/g)?.length, 4);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("over the cap, with another lead running, the child waits ready in its lead's queue", async () => {
  const { home, root } = setup();
  try {
    const other = createTask(home, human, { title: "Other" }, { status: "ready" }, at).id;
    startDelegation(home, human, { task: other, lead: "session:l3", via: "launch" }, at);
    setLeadCap(home, human, 2);
    const out = await ask(home, "session:l1", root, "session:l2");
    assert.equal(out.outcome, "done");
    assert.equal((out as { result: { started: boolean } }).result.started, false);
    assert.equal(readDelegations(home).length, 2, "no delegation until a slot frees");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
