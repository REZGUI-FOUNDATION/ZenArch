import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { toAsks, waitingCount } from "../ui/src/lib/needs.ts";

const agent = { nativeStatus: "pending_approval", openIssues: 0, liveRuns: 0, paused: false, ended: false, state: "idle" as const };
const report: Sitrep = {
  from: "a", to: "b", sessions: [], quota: { recorded: false, why: "t" },
  needsYou: [
    { session: "11111111-x", project: "zen", reason: "permission", tool: "Bash", since: "2026-12-13T09:00:00.000Z", waitingMs: 600_000 },
    { session: "22222222-y", reason: "idle-prompt", message: "Done.", since: "2026-12-13T09:30:00.000Z", waitingMs: 60_000 },
  ],
  agents: [{ company: "c1", companyName: "Lab", source: "paperclip", seenAt: "t", pendingApprovals: 2, agents: [
    { ...agent, agent: "a1", name: "Builder", needsYou: { reason: "approval" } },
    { ...agent, agent: "a2", name: "Old", needsYou: { reason: "approval" }, ended: true },
  ] }],
};

test("asks keep the sessions' oldest-first order, then agents, then the company line", () => {
  const asks = toAsks(report);
  assert.deepEqual(asks.map((a) => [a.who, a.reason]), [["zen", "permission"], ["22222222", "idle-prompt"], ["Builder", "approval"], ["Lab", "approvals"]]);
  assert.equal(asks[0]?.tool, "Bash");
  assert.equal(asks[1]?.message, "Done.");
  assert.equal(asks[3]?.n, 2);
});

test("the waiting count is session asks plus pending approvals", () => {
  assert.equal(waitingCount(report), 4);
});
