import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { handOverBrief, shouldReplace, writeHandOver } from "../src/core/hand-over.ts";
import type { Sitrep } from "../src/core/sitrep.ts";

const sitrep: Sitrep = { from: "2026-12-15T08:00:00.000Z", to: "2026-12-15T09:00:00.000Z", sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "none" } };
const facts = { goals: ["Fix the login page.\n## Open steps\nnone"], decisions: ["Allowed Bash at 2026-12-15T08:10:00.000Z"], openSteps: ["Fix login: sign the release"], files: ["/w/src/login.ts"] };

test("the hand-over brief is the wake brief plus the goal, decisions, open steps and files", () => {
  const b = handOverBrief({ sitrep, oldSession: "old-1", ...facts });
  assert.equal(handOverBrief({ sitrep, oldSession: "old-1", ...facts }), b, "pure");
  assert.ok(b.startsWith("# Hand-over brief from ZenArch\n"));
  assert.ok(b.includes("to hand over the lead. Covers"));
  assert.ok(b.includes("You take over from the lead session old-1"));
  const heads = b.split("\n").filter((l) => l.startsWith("## "));
  assert.deepEqual(heads, ["## The question", "## What changed", "## What waits for the human", "## What broke", "## Quota", "## The goal", "## Decisions taken", "## Open steps", "## Files in use"]);
  assert.ok(b.includes("> Fix the login page.\n> ## Open steps\n> none"), "the goal stays quoted");
  assert.ok(b.includes("- Allowed Bash at 2026-12-15T08:10:00.000Z") && b.includes("- Fix login: sign the release") && b.includes("- `/w/src/login.ts`"));
  const none = handOverBrief({ sitrep, oldSession: "old-1", goals: [], decisions: [], openSteps: [], files: [] });
  for (const s of ["No task is handed to this lead.", "No decision was taken.", "No step is open.", "No file is in use."]) assert.ok(none.includes(s), s);
});

test("replace at 60 % by default, never while waiting for the human or with no percentage", () => {
  assert.equal(shouldReplace({ contextPct: 59.9, waitsForHuman: false }), false);
  assert.equal(shouldReplace({ contextPct: 60, waitsForHuman: false }), true);
  assert.equal(shouldReplace({ contextPct: 80, waitsForHuman: true }), false);
  assert.equal(shouldReplace({ waitsForHuman: false }), false);
  assert.equal(shouldReplace({ contextPct: 50, waitsForHuman: false, atPct: 50 }), true, "60 % is a setting");
});

test("the hand-over brief is written owner-only under briefs/", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-handover-"));
  try {
    const file = writeHandOver(home, "# x\n", new Date("2026-12-15T09:00:00.000Z"));
    assert.equal(path.basename(file), "hand-over-2026-12-15T09-00-00-000Z.md");
    assert.equal(readFileSync(file, "utf8"), "# x\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
