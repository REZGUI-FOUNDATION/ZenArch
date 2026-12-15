// Task P5-018: every cost cell is a value with its source and kind, or "not recorded" with the reason.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { CompanyAgents } from "../src/core/agents.ts";
import { companyCosts, sessionCost, totalUsd } from "../src/core/cost.ts";

describe("cost cells (P5-018, milestone M5-D)", () => {
  it("a Claude Code session: the status line estimate, labelled, or the reason it is missing", () => {
    assert.deepEqual(sessionCost({ ts: "x", costUsd: 0.25 }), { recorded: true, value: 0.25, unit: "USD", kind: "estimate", source: "Claude Code status line (list price estimate)" });
    assert.deepEqual(sessionCost({ ts: "x", costUsd: 0 }).recorded, true, "zero is a value");
    assert.deepEqual(sessionCost(undefined), { recorded: false, reason: "no status line from this session yet" });
    for (const bad of [{}, { costUsd: -1 }, { costUsd: "1" }, { costUsd: Number.NaN }]) assert.deepEqual(sessionCost(bad), { recorded: false, reason: "the status line sent no cost" });
  });

  it("agent company agents say their tool reports no cost; ended agents are left out", () => {
    const c: CompanyAgents = { company: "c1", companyName: "Zen", source: "paperclip", seenAt: "t", pendingApprovals: 0, agents: [
      { agent: "a", name: "CEO", state: "idle", paused: false, ended: false, nativeStatus: "idle", openIssues: 0, liveRuns: 0 },
      { agent: "b", name: "Old", state: "idle", paused: false, ended: true, nativeStatus: "terminated", openIssues: 0, liveRuns: 0 },
    ] };
    assert.deepEqual(companyCosts([c]), [{ agent: "Zen/CEO", source: "paperclip", cell: { recorded: false, reason: "paperclip reports no cost per agent to ZenArch" } }]);
  });

  it("totals only recorded cells, to the cent", () => {
    assert.equal(totalUsd([sessionCost({ costUsd: 0.1 }), sessionCost({ costUsd: 0.2 }), sessionCost(undefined)]), 0.3);
    assert.equal(totalUsd([sessionCost(undefined)]), undefined);
  });
});
