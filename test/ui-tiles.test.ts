import assert from "node:assert/strict";
import { test } from "node:test";
import type { Row } from "../ui/src/lib/rows.ts";
import { oldestWait, tally } from "../ui/src/lib/tiles.ts";

const row = (key: string, kind: Row["kind"]): Row => ({ key, name: key, kind, paused: false, tool: "session" });

test("tally counts rows by state, sessions and agents apart", () => {
  const t = tally([row("s:1", "working"), row("s:2", "working"), row("a:p:c:1", "working"), row("a:p:c:2", "stuck"), row("s:3", "needs"), row("s:4", "idle")]);
  assert.deepEqual(t.working, { sessions: 2, agents: 1 });
  assert.deepEqual(t.stuck, { sessions: 0, agents: 1 });
  assert.deepEqual(t.needs, { sessions: 1, agents: 0 });
  assert.deepEqual(t.idle, { sessions: 1, agents: 0 });
});

test("tally of nothing is all zero, never missing", () => {
  const t = tally([]);
  for (const k of ["needs", "working", "stuck", "idle"] as const) assert.deepEqual(t[k], { sessions: 0, agents: 0 });
});

test("oldestWait is the longest wait, or undefined when none waits", () => {
  assert.equal(oldestWait([]), undefined);
  assert.equal(oldestWait([60_000, 360_000, 0]), 360_000);
});
