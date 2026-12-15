import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import type { AuditEntry } from "../src/core/audit.ts";
import { localSlot, MAX_OPEN, type ProposalInput, proposals, type TaskSeen, tally } from "../src/core/proposals.ts";
import { dismissProposal, hiddenIds, readProposalState, recordAccept, recordUndo } from "../src/core/proposals-store.ts";

const now = new Date("2026-12-15T12:00:00.000Z");
let seq = 0;
const entry = (action: string, actor: string, target: string, detail: Record<string, unknown>, ts = "2026-12-14T10:00:00.000Z"): AuditEntry => ({
  v: 1, seq: ++seq, ts, actor, action, target, detail, prev: "", hash: "",
});
/** One request the policy asked about, then the human's answer. */
const asked = (kind: string, behavior: "allow" | "deny", level = "L2", session = "s1", ts?: string): AuditEntry[] => [
  entry("policy.ask", `agent:${session}`, `T-${kind}`, { level, kind, rule: "mode:normal" }, ts),
  entry("decision.answer", "board", `d-${seq}`, { behavior, tool: `T-${kind}`, session }, ts),
];
const times = (n: number, f: () => AuditEntry[]): AuditEntry[] => Array.from({ length: n }, f).flat();
const input = (over: Partial<ProposalInput>): ProposalInput => ({
  audit: [], projects: new Map([["s1", "site"], ["s2", "api"]]), rules: [], tasks: [], templateTitles: new Set(),
  dismissed: new Set(), now, timeZone: "UTC", ...over,
});
const task = (id: string, created: string, title = "Weekly report"): TaskSeen => ({ id, title, created, createdBy: { kind: "human" } });

describe("proposals by rules (P8-007)", () => {
  it("R1: five allows and no refusal propose an allow rule for that kind and project", () => {
    const got = proposals(input({ audit: times(5, () => asked("fetch-web", "allow")) }));
    assert.equal(got.length, 1);
    assert.deepEqual(got[0]?.change, { type: "autonomy", rule: { kind: "fetch-web", project: "site", decision: "allow" } });
    assert.equal(got[0]?.evidence.length, 5);
    assert.match(got[0]?.id ?? "", /^p-[0-9a-f]{16}$/);
  });

  it("R1 needs the threshold, no refusal, a known project and the window", () => {
    assert.deepEqual(proposals(input({ audit: times(4, () => asked("fetch-web", "allow")) })), []);
    assert.deepEqual(proposals(input({ audit: [...times(5, () => asked("fetch-web", "allow")), ...asked("fetch-web", "deny")] })), []);
    assert.deepEqual(proposals(input({ audit: times(5, () => asked("fetch-web", "allow", "L2", "s9")) })), []);
    assert.deepEqual(proposals(input({ audit: times(5, () => asked("fetch-web", "allow", "L2", "s1", "2026-11-01T10:00:00.000Z")) })), []);
    const unknown = times(5, () => [entry("decision.answer", "board", "d", { behavior: "allow", tool: "X", session: "s1" })]);
    assert.equal(tally(input({ audit: unknown })).length, 0);
  });

  it("the never-list: no floor kind, no spending, nothing seen at L3 is loosened", () => {
    for (const kind of ["publish", "change-autonomy", "change-security-settings", "spend"]) {
      assert.deepEqual(proposals(input({ audit: times(6, () => asked(kind, "allow")) })), [], kind);
    }
    assert.deepEqual(proposals(input({ audit: times(6, () => asked("run-shell", "allow", "L3")) })), []);
  });

  it("R2: three refusals propose a deny rule, even for a floor kind", () => {
    const got = proposals(input({ audit: times(3, () => asked("publish", "deny", "L2", "s2")) }));
    assert.deepEqual(got.map((p) => [p.rule, p.change]), [["R2", { type: "autonomy", rule: { kind: "publish", project: "api", decision: "deny" } }]]);
    assert.deepEqual(proposals(input({ audit: times(2, () => asked("publish", "deny")) })), []);
  });

  it("R3: the same title, weekday and hour three weeks in a row proposes a weekly task", () => {
    const tasks = [task("t1", "2026-11-30T09:10:00.000Z"), task("t2", "2026-12-07T09:40:00.000Z"), task("t3", "2026-12-14T09:05:00.000Z")];
    const got = proposals(input({ tasks }));
    assert.deepEqual(got[0]?.change, { type: "recurring", title: "Weekly report", rule: { every: "week", at: "09:00", days: [1] }, timeZone: "UTC" });
    assert.deepEqual(got[0]?.evidence, ["task:t1", "task:t2", "task:t3"]);
    assert.deepEqual(proposals(input({ tasks: tasks.slice(1) })), []);
    assert.deepEqual(proposals(input({ tasks, templateTitles: new Set(["weekly report"]) })), []);
    assert.equal(localSlot("2026-12-14T23:30:00.000Z", "Asia/Tokyo").weekday, 2);
  });

  it("nothing the rules already say, nothing hidden, at most MAX_OPEN", () => {
    const five = times(5, () => asked("fetch-web", "allow"));
    assert.deepEqual(proposals(input({ audit: five, rules: [{ kind: "fetch-web", project: "site", decision: "allow" }] })), []);
    const id = proposals(input({ audit: five }))[0]?.id ?? "";
    assert.deepEqual(proposals(input({ audit: five, dismissed: new Set([id]) })), []);
    const many = ["read", "fetch-web", "call-mcp-tool", "run-shell", "git-push"].flatMap((k) => times(5, () => asked(k, "allow")));
    assert.equal(proposals(input({ audit: many })).length, MAX_OPEN);
  });
});

describe("the proposals log (P8-007)", () => {
  it("dismiss, accept and undo are human only and hide the id for good", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-proposals-"));
    try {
      const human = { kind: "human" } as const;
      const [p] = proposals(input({ audit: times(5, () => asked("fetch-web", "allow")) }));
      assert.ok(p);
      assert.throws(() => dismissProposal(home, { kind: "agent", id: "a" }, p.id), /only the human/);
      assert.throws(() => recordAccept(home, { kind: "agent", id: "a" }, p), /only the human/);
      recordAccept(home, human, p);
      let state = readProposalState(home);
      assert.deepEqual(state.accepted.get(p.id)?.inverse, { type: "autonomy-remove", rule: { kind: "fetch-web", project: "site", decision: "allow" } });
      recordUndo(home, human, p.id);
      state = readProposalState(home);
      assert.equal(state.accepted.size, 0);
      assert.ok(hiddenIds(state).has(p.id));
      dismissProposal(home, human, "p-0123456789abcdef");
      assert.ok(hiddenIds(readProposalState(home)).has("p-0123456789abcdef"));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
