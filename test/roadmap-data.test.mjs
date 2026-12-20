// The roadmap page numbers come from the task board, never from hand-typed text.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { roadmapData } from "../scripts/roadmap-data.mjs";
import { loadMilestones, loadTasks, parseMilestones, parseTasks, stats } from "../scripts/tasks.mjs";

const HEAD = "| ID | Task | Type | Status | Lane | Needs | Link |\n|---|---|---|---|---|---|---|\n";

test("counts tasks per phase and derives each milestone status", () => {
  const rows = parseTasks(HEAD + "| P2-001 | A | feat | done | any | - | - |\n| P2-002 | B | feat | ready | any | - | - |\n| P7-001 | C | feat | board | board | - | - |\n", "t.md");
  const ms = parseMilestones("| M2-A | Decision `hook` | x | y | doing | P2-001 to P2-002 |\n", "m.md");
  const d = roadmapData(rows, ms, "2026-01-01T00:00:00.000Z");
  assert.equal(d.generated, "2026-01-01T00:00:00.000Z");
  assert.deepEqual(d.phases[2].tasks, { done: 1, ready: 1, total: 2 });
  assert.deepEqual(d.phases[2].milestones, [{ id: "M2-A", title: "Decision hook", status: "doing", done: 1, total: 2 }]);
  assert.deepEqual(d.phases[7].tasks, { done: 0, ready: 0, total: 1 });
});

test("the real board gives the same done and ready counts as tasks.mjs stats", () => {
  const rows = loadTasks(path.resolve("tasks"));
  const d = roadmapData(rows, loadMilestones(path.resolve("docs/roadmap")));
  for (const [p, c] of Object.entries(stats(rows))) {
    const n = Number(p.slice(1));
    assert.equal(d.phases[n].tasks.done, c.done);
    assert.equal(d.phases[n].tasks.ready, c.ready);
  }
});
