import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openHumanSteps } from "../src/core/steps.ts";
import { answerStep, archiveTask, createTask, openStep, readTasks } from "../src/core/tasks.ts";
import { currentSitrep } from "../src/server/source.ts";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { askCount, toAsks } from "../ui/src/lib/needs.ts";

const HUMAN = { kind: "human" as const };
const LEAD = { kind: "agent" as const, id: "lead-session-1234" };

test("open human steps: listed once, oldest first, gone once answered; archived tasks left out", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-needs-steps-"));
  try {
    const a = createTask(home, HUMAN, { title: "Pay the invoice" }, {}, new Date("2026-12-15T10:00:00Z"));
    const b = createTask(home, HUMAN, { title: "Old one" }, {}, new Date("2026-12-15T09:00:00Z"));
    openStep(home, LEAD, a.id, "Approve the payment in the bank app", new Date("2026-12-15T10:05:00Z"));
    openStep(home, HUMAN, b.id, "Plug in the key", new Date("2026-12-15T09:30:00Z"));
    const now = new Date("2026-12-15T11:00:00Z");
    const list = openHumanSteps(readTasks(home).tasks, now);
    assert.deepEqual(list.map((s) => s.title), ["Old one", "Pay the invoice"]);
    assert.equal(list[1]?.waitingMs, 55 * 60_000);
    assert.deepEqual(list[1]?.asked, LEAD);

    const step = readTasks(home).tasks.find((t) => t.id === a.id)?.steps?.[0]?.id ?? "";
    answerStep(home, HUMAN, a.id, step, "done", "paid");
    archiveTask(home, HUMAN, b.id);
    assert.deepEqual(openHumanSteps(readTasks(home).tasks, now), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the report carries open steps for the local UI only, never for MCP or the CLI", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-needs-steps-"));
  try {
    const t = createTask(home, HUMAN, { title: "Call the bank" });
    openStep(home, LEAD, t.id, "Call them before 17:00");
    assert.equal(currentSitrep(home, new Date(), true).humanSteps?.[0]?.text, "Call them before 17:00");
    assert.equal(currentSitrep(home, new Date(), false).humanSteps, undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("UI: each open step is one ask with the 'step' reason, counted once; broken items dropped", () => {
  const step = { task: "t-0000000a", title: "Call the bank", step: "s-0000000b", text: "Call them", asked: { kind: "agent" as const, id: "lead-session-1234" }, since: "2026-12-15T10:00:00Z", waitingMs: 1000 };
  const s = { from: "", to: "", sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: {}, humanSteps: [step, { task: 1 }] } as unknown as Sitrep;
  const asks = toAsks(s);
  assert.equal(asks.length, 1);
  assert.equal(asks[0]?.reason, "step");
  assert.equal(asks[0]?.key, "h:t-0000000a:s-0000000b");
  assert.equal(asks[0]?.where, "lead-ses", "the lead that asked, short");
  assert.equal(askCount(asks), 1);
  assert.equal(toAsks({ ...s, humanSteps: [{ ...step, asked: HUMAN }] } as Sitrep)[0]?.where, undefined);
});
