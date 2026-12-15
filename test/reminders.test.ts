import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { nextRun, parseRecurrence, runAfter } from "../src/core/recurrence.ts";
import { createTemplate, readTemplates, runsBetween, tick } from "../src/core/recurring.ts";
import { readTasks } from "../src/core/tasks.ts";

const human = { kind: "human" as const };
const t = (s: string): Date => new Date(s);

test("a one-off reminder rule is checked and runs once at its local time", () => {
  assert.deepEqual(parseRecurrence({ once: "2026-12-16T09:30" }), { once: "2026-12-16T09:30" });
  assert.ok("error" in parseRecurrence({ once: "2026-02-30T09:30" }));
  assert.ok("error" in parseRecurrence({ once: "2026-12-16 09:30" }));
  assert.ok("error" in parseRecurrence({ once: "2026-12-16T09:30", at: "09:30" }));
  const rule = { once: "2026-12-16T09:30" };
  assert.equal(nextRun(rule, t("2026-12-15T00:00:00Z"), "Europe/Paris").toISOString(), "2026-12-16T08:30:00.000Z");
  assert.equal(runAfter(rule, t("2026-12-16T08:30:00Z"), "Europe/Paris"), undefined);
  assert.throws(() => nextRun(rule, t("2026-12-17T00:00:00Z"), "Europe/Paris"), /passed/);
});

test("a reminder creates its task once, then archives itself; a past time is refused", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-reminder-"));
  try {
    const id = createTemplate(home, human, { fields: { title: "Call the plumber" }, rule: { once: "2026-12-16T09:30" }, timeZone: "UTC" }, t("2026-12-15T08:00:00Z"));
    assert.deepEqual(runsBetween(readTemplates(home), t("2026-12-15T00:00:00Z"), t("2026-12-20T00:00:00Z"), t("2026-12-15T08:00:00Z")), [{ id, title: "Call the plumber", at: "2026-12-16T09:30:00.000Z" }]);
    assert.deepEqual(tick(home, t("2026-12-16T09:00:00Z")), []);
    assert.equal(tick(home, t("2026-12-16T09:30:30Z")).length, 1);
    assert.equal(readTemplates(home)[0]?.archived, true);
    assert.deepEqual(tick(home, t("2026-12-17T09:30:30Z")), []);
    assert.equal(readTasks(home).tasks.length, 1);
    assert.throws(() => createTemplate(home, human, { fields: { title: "late" }, rule: { once: "2026-12-01T09:00" }, timeZone: "UTC" }, t("2026-12-15T08:00:00Z")), /passed/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a reminder missed while ZenArch was off runs once at start, then archives itself", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-reminder-"));
  try {
    createTemplate(home, human, { fields: { title: "Pay the bill" }, rule: { once: "2026-12-16T09:30" }, timeZone: "UTC" }, t("2026-12-15T08:00:00Z"));
    assert.equal(tick(home, t("2026-12-18T10:00:00Z"), () => undefined, { catchUp: true }).length, 1);
    assert.equal(readTemplates(home)[0]?.archived, true);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
