// Milestone M7-A (task P7-009): a fake task goes down three levels through `zenarch_delegate` and comes back
// with a report that links the receipt of every level. Each level is a fake channel session; ZenArch only
// records, checks the limits and passes text.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { depthOf, readDelegations, startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { setLeadCap } from "../src/core/limits.ts";
import { readReceipts } from "../src/core/receipts.ts";
import { createTask, readTasks } from "../src/core/tasks.ts";
import { approveTree } from "../src/core/tree-approvals.ts";
import { handleAction } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

const human = { kind: "human" as const };
type Reply = { result?: { isError?: boolean; content: { text: string }[] } };
const tool = async (home: string, session: string, name: string, args: object): Promise<string> =>
  ((await handleAction({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }, makeTools(home, "9.9.9", session))) as Reply).result?.content[0]?.text ?? "";
const childOf = (home: string, parent: string): string => readDelegations(home).find((d) => d.parent === parent)!.task;

test("a fake task goes down three levels and comes back with a report that links every level's receipt (milestone M7-A)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-m7a-"));
  try {
    for (const id of ["session:l1", "session:l2", "session:l3", "session:l4"]) setLeadMark(home, human, id, true);
    saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }]);
    setLeadCap(home, human, 4);
    const root = createTask(home, human, { title: "Ship the blog", project: "/w/blog" }, { status: "doing" }).id;
    startDelegation(home, human, { task: root, lead: "session:l1", via: "channel" });
    approveTree(home, human, root);

    assert.match(await tool(home, "l1", "zenarch_delegate", { task: root, title: "Write the post", lead: "session:l2" }), /^Delegated:/);
    const level2 = childOf(home, root);
    assert.match(await tool(home, "l2", "zenarch_delegate", { task: level2, title: "Check the links", lead: "session:l3" }), /^Delegated:/);
    const level3 = childOf(home, level2);
    assert.deepEqual([depthOf(readDelegations(home), level2), depthOf(readDelegations(home), level3)], [2, 3]);
    assert.match(await tool(home, "l3", "zenarch_delegate", { task: level3, title: "Too deep", lead: "session:l4" }), /delegation refused: depth/, "level 4 is refused");

    assert.match(await tool(home, "l3", "zenarch_report_task", { task: level3, summary: "Links checked." }), /^Report saved/);
    assert.match(await tool(home, "l2", "zenarch_report_task", { task: level2, summary: "Post written." }), /^Report saved/);
    assert.match(await tool(home, "l1", "zenarch_report_task", { task: root, summary: "Blog shipped." }), /^Report saved/);

    const receipt = (task: string) => readReceipts(home).receipts.find((r) => r.task === task && r.action === "task.report")!.id;
    const top = readFileSync(path.join(home, "reports", `${root}.md`), "utf8");
    const mid = readFileSync(path.join(home, "reports", `${level2}.md`), "utf8");
    assert.match(top, new RegExp(`- ${level2} .*report reports/${level2}\\.md, receipt ${receipt(level2)}`));
    assert.match(mid, new RegExp(`- ${level3} .*report reports/${level3}\\.md, receipt ${receipt(level3)}`));
    assert.ok(receipt(root), "the root has its own receipt");
    assert.deepEqual([root, level2, level3].map((t) => readTasks(home).tasks.find((x) => x.id === t)!.status), ["review", "review", "review"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
