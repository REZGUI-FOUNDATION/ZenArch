import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { readDelegations, startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { setLeadCap } from "../src/core/limits.ts";
import { requestAction } from "../src/core/request-action.ts";
import { createTask } from "../src/core/tasks.ts";
import { approveTree, rootOf, treeApproved } from "../src/core/tree-approvals.ts";

// P7-014 (board Q7 A): an agent's first child task in a tree asks the human once, whatever the autonomy rules say.
const human = { kind: "human" as const };
const at = new Date(Date.now() + 60_000);
const ask = (home: string, from: string, parent: string, lead: string) =>
  requestAction({ kind: "task.delegate", target: parent, params: { title: `Part for ${lead}`, lead }, source: { kind: "agent", id: from } }, { home, now: at });

test("the first child of a tree asks even with an allow rule; after the human approves the tree, the rules decide", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-tree-"));
  try {
    const root = createTask(home, human, { title: "Ship", project: "/w/blog" }, { status: "ready" }, at).id;
    for (const id of ["session:l1", "session:l2", "session:l3"]) setLeadMark(home, human, id, true, at);
    startDelegation(home, human, { task: root, lead: "session:l1", via: "launch" }, at);
    saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }], at);
    setLeadCap(home, human, 4);

    const first = await ask(home, "l1", root, "session:l2");
    assert.equal(first.outcome, "asks");
    assert.equal(first.rule, "tree");
    assert.equal(readDelegations(home).length, 1, "nothing is written before the human answers");

    assert.throws(() => approveTree(home, { kind: "agent", id: "l1" }, root, at), /only the human/);
    assert.equal(approveTree(home, human, root, at), root);
    const second = await ask(home, "l1", root, "session:l2");
    assert.equal(second.outcome, "done");
    const child = (second as { result: { task: string } }).result.task;
    assert.equal(rootOf(home, child), root);
    assert.equal(treeApproved(home, rootOf(home, child)), true, "a child of the child is in the same tree");
    assert.equal((await ask(home, "l2", child, "session:l3")).outcome, "done", "later children go to the autonomy rules");

    saveAutonomy(home, human, [], at);
    assert.equal((await ask(home, "l1", root, "session:l3")).outcome, "asks", "without a rule the agent still asks");
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.match(/"action":"delegation.tree.approve"/g)?.length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
