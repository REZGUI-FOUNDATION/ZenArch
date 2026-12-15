import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { isLive, lastContact, LIVE_MS } from "../ui/src/lib/contact.ts";

const agent = { nativeStatus: "idle", openIssues: 0, liveRuns: 0, paused: false, ended: false, state: "idle" as const };
const s: Sitrep = {
  from: "", to: "", sessions: [], needsYou: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "t" },
  agents: [{ company: "c", source: "paperclip", seenAt: "2026-12-14T10:05:00.000Z", pendingApprovals: 0, agents: [
    { ...agent, agent: "a", name: "A", lastHeartbeatAt: "2026-12-14T10:00:10.000Z" },
    { ...agent, agent: "b", name: "B", lastHeartbeatAt: "2026-12-14T10:00:40.000Z" },
    { ...agent, agent: "c", name: "C" },
  ] }],
};

test("contact: the latest activity event is the sessions tool's signal, the latest heartbeat is a company's", () => {
  const m = lastContact(s, [{ ts: "2026-12-14T10:00:00.000Z", kind: "tool" }, { ts: "2026-12-14T10:00:20.000Z", kind: "stop" }]);
  assert.equal(m.get("session"), Date.parse("2026-12-14T10:00:20.000Z"));
  assert.equal(m.get("agents:paperclip/c"), Date.parse("2026-12-14T10:00:40.000Z"), "per container hub; seenAt is the poll time, not a signal");
});

test("contact: no signal means no entry; a bad time is ignored", () => {
  assert.equal(lastContact({ ...s, agents: [] }, undefined).size, 0);
  assert.equal(lastContact({ ...s, agents: [] }, [{ ts: "nope", kind: "tool" }]).size, 0);
});

test("contact: live inside the last minute only", () => {
  const at = Date.parse("2026-12-14T10:00:00.000Z");
  assert.equal(isLive(at, at + LIVE_MS), true);
  assert.equal(isLive(at, at + LIVE_MS + 1), false);
  assert.equal(isLive(undefined, at), false);
});
