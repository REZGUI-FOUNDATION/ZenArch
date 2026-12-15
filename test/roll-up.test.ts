import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { readInboxFrom } from "../src/core/chat.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { readReceipts } from "../src/core/receipts.ts";
import { childLinks, rollUpSection } from "../src/core/roll-up.ts";
import { createTask } from "../src/core/tasks.ts";
import { handleAction } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

// P7-006: a child's report reaches its parent's lead, and the parent's report links each child's report and receipt.
const human = { kind: "human" as const };
const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const report = (home: string, session: string, task: string, summary: string) =>
  handleAction({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_report_task", arguments: { task, summary } } }, makeTools(home, "9.9.9", session));

test("a child's report goes up to the parent's lead; the parent's report links each level", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-roll-up-"));
  try {
    saveAutonomy(home, human, [{ kind: "call-mcp-tool", decision: "allow" }]);
    const root = createTask(home, human, { title: "Ship the blog" }, { status: "doing" }).id;
    const child = createTask(home, human, { title: "Write the post" }, { status: "doing" }).id;
    const idle = createTask(home, human, { title: "Draw a picture" }, { status: "doing" }).id;
    startDelegation(home, human, { task: root, lead: "session:l1", via: "channel" });
    startDelegation(home, human, { task: child, lead: "session:l2", via: "channel", parent: root });
    startDelegation(home, human, { task: idle, lead: "session:l3", via: "channel", parent: root });

    await report(home, "l2", child, `Post written. ${fakeKey}`);
    const inbox = readInboxFrom(home, "l1", 0).messages.map((m) => m.text).join("\n");
    const childReceipt = readReceipts(home).receipts.find((r) => r.task === child)!.id;
    assert.match(inbox, new RegExp(`child task ${child} of ${root} reported \\(receipt ${childReceipt}\\)`));
    assert.doesNotMatch(inbox, /zzzzzzzz/, "the summary passes the send gate");

    await report(home, "l1", root, "Blog shipped.");
    const text = readFileSync(path.join(home, "reports", `${root}.md`), "utf8");
    assert.match(text, /## Child tasks \(links written by ZenArch\)/);
    assert.match(text, new RegExp(`- ${child} \\(Write the post\\), lead \`session:l2\`: report reports/${child}\\.md, receipt ${childReceipt}\\n`));
    assert.match(text, new RegExp(`- ${idle} \\(Draw a picture\\), lead \`session:l3\`: no report yet, no receipt yet, still running`));
    const rootReceipt = readReceipts(home).receipts.find((r) => r.task === root)!;
    assert.deepEqual(rootReceipt.proof.files, [], "the parent never gets a child's proof as its own");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("no child, no section (pure)", () => {
  assert.equal(rollUpSection(childLinks([], "t-00000001", new Map(), [], () => false)), "");
});
