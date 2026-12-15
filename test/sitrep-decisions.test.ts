import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { PendingDecision } from "../src/core/decisions.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";
import { currentSitrep } from "../src/server/source.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";

const from = new Date("2026-12-15T00:00:00Z");
const to = new Date("2026-12-15T03:00:30Z");
const pending: PendingDecision = { id: "11111111-1111-4111-8111-111111111111", ts: "2026-12-15T03:00:00.000Z", expires: "2026-12-15T03:00:25.000Z", tool_name: "Bash", tool_input: { command: "secret stuff" }, session_id: "s1", cwd: "D:\\work\\zen" };

test("no pending decision: the report has no decisions field and no section", () => {
  const s = buildSitrep([], { from, to });
  assert.equal("decisions" in s, false);
  assert.doesNotMatch(sitrepMarkdown(s), /Pending decisions/);
});

test("pending decisions with their age, without the tool input or the full path", () => {
  const s = buildSitrep([], { from, to, decisions: [pending] });
  assert.deepEqual(s.decisions, [{ id: pending.id, tool: "Bash", session: "s1", project: "zen", since: pending.ts, waitingMs: 30_000 }]);
  const md = sitrepMarkdown(s);
  assert.match(md, /## Pending decisions\n\n- Bash in zen \(s1\): waiting 30 s since 2026-12-15T03:00:00.000Z/);
  assert.doesNotMatch(JSON.stringify(s) + md, /secret stuff|work/);
});

test("the server's report reads the pending files of the home", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-sitrep-dec-"));
  try {
    const now = new Date();
    const id = "22222222-2222-4222-8222-222222222222";
    mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
    const hook = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s2", tool_name: "Write", tool_input: {} });
    writeFileSync(path.join(home, "decisions", "pending", `${id}.json`), JSON.stringify(pendingRequest(hook, id, new Date(now.getTime() - 5_000), 60_000)));
    assert.deepEqual(currentSitrep(home, now).decisions?.map((d) => [d.id, d.tool, d.waitingMs]), [[id, "Write", 5_000]]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
