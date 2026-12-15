import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendRecord } from "../src/core/control.ts";
import type { Source } from "../src/core/control.ts";
import { MAX_STEP_TEXT } from "../src/core/steps.ts";
import { answerStep, createTask, moveTask, openStep, readTasks } from "../src/core/tasks.ts";

const HUMAN: Source = { kind: "human" };
const LEAD: Source = { kind: "agent", id: "lead-1" };
const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-steps-"));

test("milestone M3-F: an open step puts the task in waiting; it goes back to doing when the last step is answered", () => {
  const home = tmp();
  try {
    const t = moveTask(home, HUMAN, createTask(home, HUMAN, { title: "Ship" }).id, "doing");
    const one = openStep(home, LEAD, t.id, "  Sign in to the store  ");
    assert.equal(one.status, "waiting");
    assert.deepEqual(one.steps!.map((s) => [s.text, s.asked.kind, s.state]), [["Sign in to the store", "agent", "open"]]);
    const two = openStep(home, HUMAN, t.id, "Plug in the phone");
    const [a, b] = two.steps!.map((s) => s.id);

    const half = answerStep(home, HUMAN, t.id, a, "done", "signed in");
    assert.equal(half.status, "waiting", "one step is still open");
    assert.equal(half.steps![0]!.note, "signed in");
    const back = answerStep(home, HUMAN, t.id, b, "declined", "no phone here");
    assert.equal(back.status, "doing");
    assert.deepEqual(back.steps!.map((s) => s.state), ["done", "declined"]);
    assert.equal(readTasks(home).problems.length, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("milestone M3-F: only the human closes a step; the writer refuses, and a forged record is a problem, never applied", () => {
  const home = tmp();
  try {
    const t = createTask(home, HUMAN, { title: "Pay" });
    const step = openStep(home, LEAD, t.id, "Approve the payment").steps![0]!.id;
    assert.throws(() => answerStep(home, LEAD, t.id, step, "done"), /only the human/);
    appendRecord(home, "tasks", { source: LEAD, op: "step.done", id: t.id, data: { step } });
    const read = readTasks(home);
    assert.equal(read.tasks[0]!.status, "waiting");
    assert.equal(read.tasks[0]!.steps![0]!.state, "open");
    assert.match(read.problems.join(), /only the human closes a step/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bad steps are refused", () => {
  const home = tmp();
  try {
    const t = createTask(home, HUMAN, { title: "X" });
    assert.throws(() => openStep(home, HUMAN, t.id, ""), /1 to/);
    assert.throws(() => openStep(home, HUMAN, t.id, "a".repeat(MAX_STEP_TEXT + 1)), /1 to/);
    assert.throws(() => answerStep(home, HUMAN, t.id, "s-00000000", "done"), /no open step/);
    const step = openStep(home, HUMAN, t.id, "Do it").steps![0]!.id;
    assert.throws(() => answerStep(home, HUMAN, t.id, step, "done", 5), /note/);
    answerStep(home, HUMAN, t.id, step, "done");
    assert.throws(() => answerStep(home, HUMAN, t.id, step, "done"), /no open step/, "answered once only");
    moveTask(home, HUMAN, t.id, "done");
    assert.throws(() => openStep(home, HUMAN, t.id, "More"), /closed/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
