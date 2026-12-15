import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { askCount, toAsks, waitingCount, withoutCarded } from "../ui/src/lib/needs.ts";

const agent = { nativeStatus: "pending_approval", openIssues: 0, liveRuns: 0, paused: false, ended: false, state: "idle" as const };
const report: Sitrep = {
  from: "a", to: "b", sessions: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" },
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

test("header, tile and panel count the same (P1-081): a company approval alone is 1, not 0", () => {
  const only: Sitrep = { ...report, needsYou: [], agents: [{ ...report.agents[0]!, pendingApprovals: 1, agents: [] }] };
  assert.equal(waitingCount(only), 1);
  assert.equal(askCount(toAsks(only)), 1);
  // the agent waiting for approval is one of its company's 2, not a third
  assert.equal(askCount(toAsks(report)), 4);
  // without a company line, a waiting agent counts on its own
  const noLine: Sitrep = { ...report, needsYou: [], agents: [{ ...report.agents[0]!, pendingApprovals: 0 }] };
  assert.equal(askCount(toAsks(noLine)), 1);
});

test("decision cards count everywhere, and replace their session's plain permission line (P2-013)", () => {
  const card = (id: string, session: string) => ({ id, ts: "t", expires: "e", tool: "Bash", input: "ls", session });
  // the card for session 11111111-x replaces its "permission" ask: 4 - 1 + 1
  assert.equal(waitingCount(report, [card("a", "11111111-x")]), 4);
  assert.deepEqual(withoutCarded(toAsks(report), [card("a", "11111111-x")]).map((a) => a.reason), ["idle-prompt", "approval", "approvals"]);
  // a card for a session with no ask adds one; an idle-prompt ask is never hidden
  assert.equal(waitingCount(report, [card("b", "other"), card("c", "22222222-y")]), 6);
  assert.equal(waitingCount(report, []), 4);
});
