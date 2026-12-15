import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { depthOf, readDelegations, startDelegation } from "../src/core/delegations.ts";
import { setLeadMark } from "../src/core/leads.ts";
import { setLeadCap } from "../src/core/limits.ts";
import { createTask } from "../src/core/tasks.ts";
import { approveTree } from "../src/core/tree-approvals.ts";
import { handleAction, handleMessage } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

// P7-015: the channel tool `zenarch_delegate` builds a `task.delegate` request with the channel's own session.
type Reply = { result?: { isError?: boolean; tools?: { name: string }[]; content: { text: string }[] } };
const human = { kind: "human" as const };
const call = (name: string, args: object) => ({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } });
const text = (r: unknown) => (r as Reply).result?.content[0]?.text ?? "";

function setup(): { home: string; root: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-mcp-delegate-"));
  const root = createTask(home, human, { title: "Ship", project: "/w/blog" }, { status: "ready" }).id;
  for (const id of ["session:l1", "session:l2"]) setLeadMark(home, human, id, true);
  startDelegation(home, human, { task: root, lead: "session:l1", via: "channel" });
  saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }]);
  setLeadCap(home, human, 4);
  return { home, root };
}

test("zenarch_delegate is listed only in channel mode", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-mcp-delegate-"));
  try {
    const names = (set: ReturnType<typeof makeTools>) => ((handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, set) as Reply).result?.tools ?? []).map((t) => t.name);
    assert.ok(!names(makeTools(home, "9.9.9")).includes("zenarch_delegate"));
    assert.ok(names(makeTools(home, "9.9.9", "l1")).includes("zenarch_delegate"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the holding lead hands a child down; the first child of a tree asks the human first", async () => {
  const { home, root } = setup();
  try {
    const set = makeTools(home, "9.9.9", "l1");
    const args = { task: root, title: "Write the post", lead: "session:l2" };
    assert.match(text(await handleAction(call("zenarch_delegate", args), set)), /not run: ZenArch's policy asks the human first \(tree\)/);
    approveTree(home, human, root);
    assert.match(text(await handleAction(call("zenarch_delegate", args), set)), /^Delegated: t-[0-9a-f]{8} is with session:l2\.$/);
    const child = readDelegations(home).find((d) => d.parent === root)!;
    assert.equal(depthOf(readDelegations(home), child.task), 2);
    const other = makeTools(home, "9.9.9", "l2");
    assert.match(text(await handleAction(call("zenarch_delegate", { ...args, lead: "session:l1" }), other)), /delegation refused: not-a-lead/, "a session that does not hold the task is refused");
    assert.match(text(await handleAction(call("zenarch_delegate", { ...args, lead: "l2" }), set)), /refused \(params\): the lead is a session of the register/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
