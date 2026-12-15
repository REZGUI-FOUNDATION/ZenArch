import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import type { JournalRecord } from "../src/core/journal.ts";
import { proofFrom, shownPath } from "../src/core/proof.ts";
import { checkReceipt, hasProof } from "../src/core/receipts.ts";

const project = path.resolve("/work/app");
let n = 0;
const rec = (ts: string, type: string, data: Record<string, unknown>, source = "claude-code"): JournalRecord => ({ v: 1, id: String(n++), ts, type, source, data: { session_id: "s1", ...data } });
const edit = (ts: string, file: string, tool = "Edit", type = "hook.post-tool-use") => rec(ts, type, { tool_name: tool, tool_input: { file_path: file } });
const bash = (ts: string, command: string, ok: boolean) => rec(ts, ok ? "hook.post-tool-use" : "hook.post-tool-use-failure", { tool_name: "Bash", tool_input: { command } });
const w = { session: "s1", from: "2026-12-15T10:00:00Z", to: "2026-12-15T11:00:00Z", project };

test("proof lists the session's own edits and commands inside the window, and nothing else", () => {
  const a = path.join(project, "src", "a.ts");
  const records = [
    edit("2026-12-15T09:59:59Z", path.join(project, "before.ts")),
    edit("2026-12-15T10:05:00Z", a),
    edit("2026-12-15T10:06:00Z", a, "Write"),
    edit("2026-12-15T10:07:00Z", path.join(project, "failed.ts"), "Edit", "hook.post-tool-use-failure"),
    bash("2026-12-15T10:10:00Z", "npm test", false),
    bash("2026-12-15T10:20:00Z", "npm test", true),
    rec("2026-12-15T10:30:00Z", "hook.post-tool-use", { session_id: "s2", tool_name: "Edit", tool_input: { file_path: path.join(project, "other.ts") } }),
    edit("2026-12-15T10:40:00Z", path.resolve("/etc/hosts")),
    { ...edit("2026-12-15T10:41:00Z", path.join(project, "x.ts")), source: "paperclip" },
    edit("2026-12-15T11:00:01Z", path.join(project, "after.ts")),
  ];
  const proof = proofFrom(records, w, (f) => f === a);
  assert.deepEqual(proof.files, [{ path: "src/a.ts", exists: true }, { path: path.resolve("/etc/hosts"), exists: false }]);
  assert.deepEqual(proof.commands, [{ command: "npm test", ok: false }, { command: "npm test", ok: true }], "a failed command stays failed");
  assert.equal(proof.diff, undefined);
  assert.ok(!("error" in checkReceipt({ action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:s1" }, proof, effect: "", undo: "none" })), "the proof fits a receipt");
});

test("no signal, no proof (milestone M3-H, first half)", () => {
  const proof = proofFrom([bash("2026-12-15T12:00:00Z", "npm test", true)], w, () => true);
  assert.equal(hasProof(proof), false);
});

test("shownPath keeps a path outside the project as recorded", () => {
  assert.equal(shownPath(path.join(project, "a", "b.ts"), project), "a/b.ts");
  assert.equal(shownPath(path.resolve("/work/apple/x.ts"), project), path.resolve("/work/apple/x.ts"));
  assert.equal(shownPath("rel.ts", project), "rel.ts");
});
