import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { archiveTemplate, createTemplate, readTemplates, startRecurring, tick } from "../src/core/recurring.ts";
import type { AuditFn } from "../src/core/recurring.ts";
import { readTasks } from "../src/core/tasks.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-recurring-"));
const human = { kind: "human" as const };
const t = (s: string): Date => new Date(s);

function recorder(): { log: AuditFn; entries: { action: string; target: string; detail: unknown }[] } {
  const entries: { action: string; target: string; detail: unknown }[] = [];
  return { log: (e) => entries.push(e), entries };
}

test("a due template creates its task once, even if the tick runs again or ZenArch restarts", () => {
  const home = tmp();
  try {
    const id = createTemplate(home, human, { fields: { title: "Daily check" }, rule: { every: "day", at: "09:00" }, timeZone: "UTC" }, t("2026-12-15T08:00:00Z"));
    const a = recorder();
    assert.deepEqual(tick(home, t("2026-12-15T08:59:00Z"), a.log), [], "not yet");
    const made = tick(home, t("2026-12-15T09:00:30Z"), a.log);
    assert.equal(made.length, 1);
    assert.deepEqual(tick(home, t("2026-12-15T09:01:30Z"), a.log), [], "the same run never twice");
    const task = readTasks(home).tasks[0];
    assert.equal(task?.title, "Daily check");
    assert.equal(task?.recurring, id);
    assert.equal(task?.status, "inbox");
    assert.deepEqual(task?.createdBy, { kind: "automation", id });
    assert.deepEqual(a.entries.map((e) => e.action), ["task.recurring.run"]);
    assert.equal(readTemplates(home)[0]?.last, "2026-12-15T09:00:00.000Z");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("without catch-up (any tick after the first), missed runs are skipped and counted in one audit line", () => {
  const home = tmp();
  try {
    createTemplate(home, human, { fields: { title: "Daily", assignee: { kind: "human" } }, rule: { every: "day", at: "09:00" }, timeZone: "UTC" }, t("2026-12-10T08:00:00Z"));
    const a = recorder();
    // Off from the 10th to the 15th at 12:00: runs of the 10th to the 15th were missed.
    assert.deepEqual(tick(home, t("2026-12-15T12:00:00Z"), a.log), []);
    assert.deepEqual(a.entries, [{ action: "task.recurring.missed", target: readTemplates(home)[0]?.id, detail: { count: 6, last: "2026-12-15T09:00:00.000Z" } }]);
    assert.deepEqual(readTasks(home).tasks, []);
    // The next day runs on time; it is ready because the template has an assignee.
    assert.equal(tick(home, t("2026-12-16T09:00:10Z"), a.log).length, 1);
    assert.equal(readTasks(home).tasks[0]?.status, "ready");
    // Seen one minute late is still on time; a missed run before it is counted.
    assert.equal(tick(home, t("2026-12-18T09:01:00Z"), a.log).length, 1);
    assert.deepEqual(a.entries.at(-2)?.detail, { count: 1, last: "2026-12-18T09:00:00.000Z" });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("at start, one catch-up run however many runs were missed (board answer Q2); never twice", () => {
  const home = tmp();
  try {
    const id = createTemplate(home, human, { fields: { title: "Daily" }, rule: { every: "day", at: "09:00" }, timeZone: "UTC" }, t("2026-12-10T08:00:00Z"));
    const a = recorder();
    // Off from the 10th to the 15th at 12:00: six runs were missed; the first pass makes one task for the latest.
    const made = tick(home, t("2026-12-15T12:00:00Z"), a.log, { catchUp: true });
    assert.equal(made.length, 1);
    assert.deepEqual(a.entries, [
      { action: "task.recurring.missed", target: id, detail: { count: 5, last: "2026-12-15T09:00:00.000Z" } },
      { action: "task.recurring.run", target: id, detail: { task: made[0], at: "2026-12-15T09:00:00.000Z", catchUp: true } },
    ]);
    assert.deepEqual(tick(home, t("2026-12-15T12:01:00Z"), a.log, { catchUp: true }), [], "a second start the same day makes nothing");
    assert.equal(readTasks(home).tasks.length, 1);
    // Nothing missed: the catch-up pass makes nothing extra.
    assert.deepEqual(tick(home, t("2026-12-15T20:00:00Z"), a.log, { catchUp: true }), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("startRecurring catches up on its first pass only", () => {
  const home = tmp();
  try {
    createTemplate(home, human, { fields: { title: "Nightly" }, rule: { every: "day", at: "00:00" }, timeZone: "UTC" }, new Date(Date.now() - 3 * 86_400_000));
    const a = recorder();
    const s = startRecurring(home, a.log, 3_600_000);
    s.stop();
    assert.equal(readTasks(home).tasks.length, 1, "one catch-up task at start");
    // Just after midnight UTC the latest run is on time rather than a catch-up: either way, one run.
    assert.equal(a.entries.filter((e) => e.action === "task.recurring.run").length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("archived templates stop; bad templates are refused", () => {
  const home = tmp();
  try {
    const id = createTemplate(home, human, { fields: { title: "Weekly" }, rule: { every: "week", at: "07:00", days: [1] }, timeZone: "Africa/Algiers" }, t("2026-12-15T00:00:00Z"));
    archiveTemplate(home, human, id);
    assert.deepEqual(tick(home, t("2026-12-21T06:00:30Z")), []);
    assert.throws(() => archiveTemplate(home, human, "r-00000000"), /no recurring/);
    assert.throws(() => createTemplate(home, human, { fields: { title: "" }, rule: { every: "day", at: "07:00" }, timeZone: "UTC" }), /title/);
    assert.throws(() => createTemplate(home, human, { fields: { title: "x" }, rule: { every: "day", at: "7" }, timeZone: "UTC" }), /HH:MM/);
    assert.throws(() => createTemplate(home, human, { fields: { title: "x" }, rule: { every: "day", at: "07:00" }, timeZone: "Mars/Base" }), RangeError);
    assert.equal(readTemplates(home).length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
