import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { readMessages, writeLink } from "../src/core/chat.ts";
import { firstMessage, scriptText, shQuote, windowsLine } from "../src/core/launch.ts";
import { setLeadMark } from "../src/core/leads.ts";
import type { Sitrep } from "../src/core/sitrep.ts";
import { lastWake, wakeLead, wakeRefusal } from "../src/core/wake.ts";

const now = new Date("2026-12-15T10:00:00.000Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
const sitrep = (fiveHourPct?: number): Sitrep => ({ from: ago(60), to: now.toISOString(), sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: fiveHourPct === undefined ? { recorded: false, why: "none" } : { recorded: true, ts: ago(1), fiveHourPct } });

test("the board's limits: 30 minutes between automatic wakes, critical passes, 90 % stops, the human always passes", () => {
  assert.equal(wakeRefusal({ reason: "escalation", now }), undefined);
  assert.match(wakeRefusal({ reason: "escalation", now, lastAuto: ago(29) }) ?? "", /30 minutes/);
  assert.equal(wakeRefusal({ reason: "escalation", now, lastAuto: ago(30) }), undefined);
  assert.equal(wakeRefusal({ reason: "lead-broke", now, lastAuto: ago(1), critical: true }), undefined);
  assert.match(wakeRefusal({ reason: "scheduled", now, fiveHourPct: 90 }) ?? "", /90 %/);
  assert.match(wakeRefusal({ reason: "lead-broke", now, fiveHourPct: 95, critical: true }) ?? "", /90 %/);
  assert.equal(wakeRefusal({ reason: "human", now, lastAuto: ago(1), fiveHourPct: 99 }), undefined);
});

test("with no live lead the brief is written and the caller launches; a second automatic wake is refused and audited", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-wake-"));
  try {
    const r = wakeLead(home, { reason: "report-due", sitrep: sitrep(10), now });
    assert.ok(r.ok && r.via === "launch");
    assert.ok(readFileSync(r.file, "utf8").startsWith("# Wake brief from ZenArch"));
    if (process.platform !== "win32") assert.equal(statSync(r.file).mode & 0o777, 0o600);
    assert.ok(r.prompt.includes(r.file));
    const again = wakeLead(home, { reason: "escalation", sitrep: sitrep(10), now: new Date(now.getTime() + 60_000) });
    assert.deepEqual(again, { ok: false, why: "an automatic wake ran less than 30 minutes ago" });
    assert.equal(lastWake(home)?.toISOString(), now.toISOString());
    const later = new Date(now.getTime() + 120_000);
    assert.equal(wakeLead(home, { reason: "human", sitrep: sitrep(99), now: later }).ok, true);
    assert.equal(lastWake(home)?.toISOString(), later.toISOString(), "a human wake moves the last wake");
    assert.equal(wakeLead(home, { reason: "escalation", sitrep: sitrep(10), now: later }).ok, false, "but not the automatic limit");
    const dir = path.join(home, "audit");
    const actions = readdirSync(dir).sort().flatMap((f) => readFileSync(path.join(dir, f), "utf8").trim().split("\n")).map((l) => (JSON.parse(l) as { action: string }).action);
    assert.deepEqual(actions, ["lead.wake", "lead.wake-refused", "lead.wake", "lead.wake-refused"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a live session the human marked as lead gets the brief as a channel message", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-wake-"));
  try {
    writeLink(home, { sessionId: "lead-1", pid: process.pid, cwd: home, startedAt: now.toISOString() });
    writeLink(home, { sessionId: "other", pid: process.pid, cwd: home, startedAt: now.toISOString() });
    setLeadMark(home, { kind: "human" }, "session:lead-1", true, now);
    const r = wakeLead(home, { reason: "human", sitrep: sitrep(), question: "Where are we?", now });
    assert.ok(r.ok && r.via === "channel" && r.session === "lead-1");
    const inbox = readMessages(home, "lead-1");
    assert.equal(inbox.length, 1);
    assert.ok(inbox[0]!.text.includes("> Where are we?"));
    assert.equal(readMessages(home, "other").length, 0, "an unmarked session is never woken");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the launch puts the first message right after claude, quoted and on one line", () => {
  assert.equal(firstMessage(undefined, shQuote), "");
  assert.equal(firstMessage("  ", shQuote), "");
  assert.ok(scriptText("/w", undefined, {}, false, "Read it's\nbrief").includes("exec claude 'Read it'\\''s brief' --dangerously-load-development-channels"));
  assert.ok(windowsLine(undefined, {}, true, "a 'b'").includes("claude 'a ''b''' --channels plugin:zenarch@zenarch-local"));
  assert.ok(scriptText("/w").includes("exec claude --dangerously-load-development-channels"), "no prompt: the line is unchanged");
});
