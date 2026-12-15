import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRegister } from "../src/core/register.ts";
import { companyAgentId } from "../ui/src/lib/register.ts";

test("the UI finds a company agent's register row by the id the server builds", () => {
  const rows = buildRegister([], [{ company: "c-1", source: "paperclip", seenAt: "2026-12-15T10:00:00Z", pendingApprovals: 0, agents: [{ agent: "a/1", name: "Lead", state: "idle", paused: false, nativeStatus: "idle", openIssues: 0, liveRuns: 0, ended: false }] }]);
  assert.equal(rows[0]!.id, companyAgentId("c-1", "a/1"));
});
