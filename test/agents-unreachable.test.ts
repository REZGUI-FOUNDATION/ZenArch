// Task P4-054: the agents fold marks a source unreachable between an outage record and the next good poll.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AGENTS_RECORD, foldAgents, REACHABLE_RECORD, UNREACHABLE_RECORD } from "../src/core/agents.ts";
import type { JournalRecord } from "../src/core/journal.ts";

let n = 0;
const rec = (type: string, ts: string, source: string, data: unknown = {}): JournalRecord => ({ v: 1, id: `r${n++}`, ts, type, source, data });
const snap = (company: string) => ({ company, agents: [], pendingApprovals: 0 });

describe("unreachable agent companies (P4-054)", () => {
  it("marks every company of the source from the first outage record, clears on reachable or a snapshot", () => {
    const base = [rec(AGENTS_RECORD, "2026-12-15T10:00:00Z", "pc", snap("a")), rec(AGENTS_RECORD, "2026-12-15T10:00:01Z", "pc", snap("b")), rec(AGENTS_RECORD, "2026-12-15T10:00:02Z", "other", snap("c"))];
    const out = [rec(UNREACHABLE_RECORD, "2026-12-15T10:05:00Z", "pc", { message: "x" }), rec(UNREACHABLE_RECORD, "2026-12-15T10:06:00Z", "pc", { message: "y" })];
    const down = foldAgents([...base, ...out]);
    assert.deepEqual(down.map((c) => c.unreachableSince), ["2026-12-15T10:05:00Z", "2026-12-15T10:05:00Z", undefined]);
    assert.deepEqual(foldAgents([...base, ...out, rec(REACHABLE_RECORD, "2026-12-15T10:07:00Z", "pc")]).map((c) => c.unreachableSince), [undefined, undefined, undefined]);
    assert.equal(foldAgents([...base, ...out, rec(AGENTS_RECORD, "2026-12-15T10:07:00Z", "pc", snap("a"))])[0]!.unreachableSince, undefined);
  });

  it("an outage with no snapshot yet shows no company", () => {
    assert.deepEqual(foldAgents([rec(UNREACHABLE_RECORD, "2026-12-15T10:05:00Z", "pc")]), []);
  });
});
