// The public task board (tasks/*.md): the real files are valid, and next/stats follow the rules.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { checkMilestones, checkTasks, deriveStatus, loadMilestones, loadTasks, nextTask, parseMilestones, parseTasks, stats, tasksOf } from "../scripts/tasks.mjs";

const HEAD = "| ID | Task | Type | Status | Lane | Needs | Link |\n|---|---|---|---|---|---|---|\n";
const rows = (body) => parseTasks(HEAD + body, "t.md");

test("the task board in tasks/ is valid", () => {
  assert.deepEqual(checkTasks(loadTasks(path.resolve("tasks"))), []);
});

test("check finds bad cells, duplicates, unknown needs and done-before-needs", () => {
  const r = rows("| P2-001 | A | feat | ✅ done | any | P2-002 | - |\n| P2-002 | B | nope | 🟢 ready | any | P9-999 | - |\n| P2-002 | C | feat | maybe | anywhere | - | - |\n| P2-003 | D | feat | ready | any |\n");
  const p = checkTasks(r).join("\n");
  for (const want of [/done before its needs/, /type "nope"/, /unknown task P9-999/, /duplicate id/, /status "maybe"/, /lane "anywhere"/, /expected 7 cells/]) assert.match(p, want);
});

test("next: first ready row in phase order with its needs done, by lane", () => {
  const r = [
    ...parseTasks(HEAD + "| P2-001 | later phase | feat | 🟢 ready | any | - | - |\n", "phase-2.md"),
    ...parseTasks(HEAD + "| P1-001 | blocked by need | feat | 🟢 ready | any | P1-002 | - |\n| P1-002 | needs a PC | test | 🟢 ready | day | - | - |\n| P1-003 | design | feat | 🎨 design | any | - | - |\n", "phase-1.md"),
  ];
  assert.equal(nextTask(r)?.id, "P2-001");
  assert.equal(nextTask(r, "day")?.id, "P1-002");
  assert.equal(nextTask(rows("| P2-001 | x | feat | ✅ done | any | - | - |\n")), undefined);
});

test("stats counts per phase and status", () => {
  const s = stats(rows("| P2-001 | a | feat | ✅ done | any | - | - |\n| P2-002 | b | feat | 🟢 ready | any | - | - |\n| P2-003 | c | feat | 🟢 ready | any | - | - |\n"));
  assert.equal(s.P2.done, 1);
  assert.equal(s.P2.ready, 2);
});

const MHEAD = "| ID | Milestone | What you get | Done when | Status | Tasks |\n|---|---|---|---|---|---|\n";

test("the roadmap milestones in docs/roadmap/ match their tasks", () => {
  assert.deepEqual(checkMilestones(loadMilestones(path.resolve("docs/roadmap")), loadTasks(path.resolve("tasks"))), []);
});

test("milestone status is derived from its tasks, ranges and lists", () => {
  const r = rows("| P2-001 | a | feat | ✅ done | any | - | - |\n| P2-002 | b | feat | 🟢 ready | any | - | - |\n| P2-003 | c | feat | 🙋 board | board | - | - |\n| P2-004 | d | feat | 🎨 design | any | - | - |\n");
  assert.equal(tasksOf("P2-001 to P2-003", r).found.length, 3);
  assert.equal(deriveStatus(tasksOf("P2-001", r).found), "done");
  assert.equal(deriveStatus(tasksOf("P2-001 to P2-002", r).found), "doing");
  assert.equal(deriveStatus(tasksOf("P2-002, P2-003", r).found), "ready");
  assert.equal(deriveStatus(tasksOf("P2-003 to P2-004", r).found), "board");
  assert.equal(deriveStatus(tasksOf("P2-004", r).found), "design");
  assert.equal(deriveStatus(tasksOf("-", r).found), undefined);
  const ms = parseMilestones(MHEAD + "| M2-A | x | y | z | 🟢 ready | P2-001 to P2-002 |\n| M2-B | x | y | z | ⏳ later | - |\n| M2-B | x | y | z | maybe | P9-001 |\n", "m.md");
  const p = checkMilestones(ms, r).join("\n");
  for (const want of [/tasks say "doing"/, /duplicate id/, /status "maybe"/, /unknown tasks "P9-001"/]) assert.match(p, want);
  assert.doesNotMatch(p, /M2-B: status is/);
});
