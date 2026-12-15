// Milestone M3-A (P3-016): a daily and a weekly recurring task run 7 simulated days unattended, with a
// restart of the scheduler in the middle, and each run creates exactly one task.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createTemplate, tick } from "../src/core/recurring.ts";
import { readTasks } from "../src/core/tasks.ts";

test("7 days unattended: every run once, none missed, none twice across a restart (milestone M3-A)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-m3a-"));
  try {
    const human = { kind: "human" as const };
    const start = Date.parse("2026-12-14T00:00:00Z"); // a Monday
    const daily = createTemplate(home, human, { fields: { title: "Daily" }, rule: { every: "day", at: "09:00" }, timeZone: "Europe/Paris" }, new Date(start));
    const weekly = createTemplate(home, human, { fields: { title: "Weekly" }, rule: { every: "week", at: "18:30", days: [1, 4] }, timeZone: "Europe/Paris" }, new Date(start));
    const actions: string[] = [];
    const step = 2 * 60_000; // a tick every 2 minutes is enough for runs on time; the real one is every minute
    const restartAt = start + 3.5 * 86_400_000;
    for (let now = start; now < start + 7 * 86_400_000; now += step) {
      if (now >= restartAt && now < restartAt + 30 * 60_000) continue; // stopped for 30 minutes, no run due then
      tick(home, new Date(now), (e) => actions.push(e.action));
    }
    const tasks = readTasks(home).tasks;
    assert.equal(tasks.filter((t) => t.recurring === daily).length, 7, "Monday to Sunday at 09:00 Paris time");
    assert.equal(tasks.filter((t) => t.recurring === weekly).length, 2, "Monday and Thursday");
    assert.equal(actions.filter((a) => a === "task.recurring.run").length, 9);
    assert.equal(actions.includes("task.recurring.missed"), false);
    assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
    // 09:00 in Paris in December is 08:00 UTC.
    assert.ok(tasks.filter((t) => t.recurring === daily).every((t) => t.created.slice(11, 13) === "08"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
