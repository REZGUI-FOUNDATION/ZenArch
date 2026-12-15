// Task P5-027: the pure fold of ACP records into session states.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ACP, foldAcp } from "../src/adapters/acp/fold.ts";
import type { JournalRecord } from "../src/core/journal.ts";

let n = 0;
const rec = (type: string, data: Record<string, unknown>): JournalRecord => ({ v: 1, id: `r${n}`, ts: `2026-12-15T10:00:${String(n++).padStart(2, "0")}Z`, type, data, source: "acp" });
const states = (recs: JournalRecord[]) => foldAcp(recs).map((r) => r.state);

describe("ACP fold (P5-027)", () => {
  it("idle, working, needs-you on a permission, working after the answer, idle on stop", () => {
    const r: JournalRecord[] = [rec(ACP.start, { session: "s", agent: "gemini" })];
    assert.deepEqual(states(r), ["idle"]);
    r.push(rec(ACP.prompt, { session: "s" }), rec(ACP.update, { session: "s", kind: "tool_call" }));
    assert.deepEqual(states(r), ["working"]);
    r.push(rec(ACP.permission, { session: "s", request: "p1" }), rec(ACP.update, { session: "s", kind: "agent_message_chunk" }));
    assert.deepEqual(foldAcp(r)[0]!.waiting, ["p1"]);
    assert.deepEqual(states(r), ["needs-you"], "an update does not hide an open request");
    r.push(rec(ACP.answered, { session: "s", request: "p1", outcome: "reject" }));
    assert.deepEqual(states(r), ["working"]);
    r.push(rec(ACP.stop, { session: "s", stopReason: "end_turn" }));
    const row = foldAcp(r)[0]!;
    assert.equal(row.state, "idle");
    assert.equal(row.stopReason, "end_turn");
    assert.equal(row.agent, "gemini");
  });

  it("an error is stuck until the next prompt; exit ends the row; other records are skipped", () => {
    const r = [rec(ACP.start, { session: "s" }), rec(ACP.prompt, { session: "s" }), rec(ACP.error, { session: "s", message: "x".repeat(300) })];
    const stuck = foldAcp(r)[0]!;
    assert.equal(stuck.state, "stuck");
    assert.equal(stuck.error?.length, 100);
    r.push(rec(ACP.prompt, { session: "s" }));
    assert.deepEqual(states(r), ["working"]);
    r.push(rec(ACP.permission, { session: "s", request: "p" }), rec(ACP.exit, { session: "s", code: 0 }));
    const ended = foldAcp(r)[0]!;
    assert.deepEqual([ended.state, ended.ended, ended.waiting], ["idle", true, []]);
    assert.deepEqual(foldAcp([rec("hook.stop", { session: "s" }), rec(ACP.prompt, {}), rec(ACP.prompt, { session: 5 })]), []);
  });
});
