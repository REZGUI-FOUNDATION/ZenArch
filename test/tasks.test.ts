import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendRecord } from "../src/core/control.ts";
import type { ControlRecord } from "../src/core/control.ts";
import { archiveTask, checkFields, createTask, editTask, foldTasks, moveTask, readTasks } from "../src/core/tasks.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-tasks-"));
const human = { kind: "human" as const };
const at = (s: string): Date => new Date(`2026-12-15T${s}Z`);

test("create, edit, move and archive fold into the board, each change with its source and time", () => {
  const home = tmp();
  try {
    const t = createTask(home, human, { title: "  Write the report ", goal: "**Goal** in Markdown", project: "blog" }, {}, at("10:00:00"));
    assert.match(t.id, /^t-[0-9a-f]{8}$/);
    assert.equal(t.title, "Write the report");
    assert.equal(t.status, "inbox");
    assert.deepEqual(t.createdBy, human);
    const e = editTask(home, human, t.id, { assignee: { kind: "lead", agent: "session-1" } }, at("10:01:00"));
    assert.deepEqual(e.assignee, { kind: "lead", agent: "session-1" });
    const m = moveTask(home, { kind: "automation", id: "dispatcher" }, t.id, "doing", at("10:02:00"));
    assert.equal(m.status, "doing");
    assert.equal(m.updated, "2026-12-15T10:02:00.000Z");
    assert.equal(m.created, "2026-12-15T10:00:00.000Z");
    assert.equal(editTask(home, human, t.id, { assignee: null }).assignee, undefined, "null clears the assignee");
    assert.equal(archiveTask(home, human, t.id).archived, true);
    assert.throws(() => moveTask(home, human, t.id, "done"), /archived/);
    const r = createTask(home, { kind: "automation", id: "r-1" }, { title: "Daily" }, { status: "ready", recurring: "r-1" });
    assert.equal(r.status, "ready");
    assert.equal(r.recurring, "r-1");
    assert.deepEqual(readTasks(home).tasks.map((x) => x.title), ["Write the report", "Daily"]);
    assert.deepEqual(readTasks(home).problems, []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bad input is refused before anything is written", () => {
  const home = tmp();
  try {
    for (const bad of [{}, { title: "" }, { title: "a\nb" }, { title: "x".repeat(201) }, { title: "x", goal: 5 }, { title: "x", assignee: { kind: "robot" } }, { title: "x", assignee: { kind: "human", agent: "y" } }, null, []]) {
      assert.throws(() => createTask(home, human, bad), Error, JSON.stringify(bad));
    }
    assert.throws(() => createTask(home, human, { title: "x", goal: "g".repeat(16 * 1024 + 1) }), /goal/);
    assert.deepEqual(readTasks(home).tasks, []);
    const t = createTask(home, human, { title: "x" });
    assert.throws(() => moveTask(home, human, t.id, "finished"), /status is one of/);
    assert.throws(() => moveTask(home, human, "t-00000000", "done"), /no task/);
    assert.throws(() => editTask(home, human, "../etc", { title: "y" }), /no task/);
    assert.ok("error" in checkFields({ project: "a\u0000b" }, false));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the fold skips and reports records it cannot apply", () => {
  const rec = (seq: number, op: string, id: string, data?: unknown): ControlRecord => ({ v: 1, seq, ts: `2026-12-15T10:00:0${seq}Z`, source: human, op, id, ...(data === undefined ? {} : { data }) });
  const { tasks, problems } = foldTasks([
    rec(1, "task.create", "t-00000001", { title: "A" }),
    rec(2, "task.create", "t-00000001", { title: "again" }),
    rec(3, "task.move", "t-00000009", { status: "done" }),
    rec(4, "task.move", "t-00000001", { status: "nope" }),
    rec(5, "task.create", "t-00000002", { title: "B", status: "weird" }),
    rec(6, "task.edit", "t-00000001", { title: "" }),
  ]);
  assert.deepEqual(tasks.map((t) => [t.title, t.status]), [["A", "inbox"]]);
  assert.deepEqual(problems, ["seq 2: bad create", "seq 3: unknown task t-00000009", "seq 4: unknown change task.move", "seq 5: bad create", "seq 6: bad edit"]);
});

test("an agent-written record keeps its agent source in the board", () => {
  const home = tmp();
  try {
    appendRecord(home, "tasks", { source: { kind: "agent", id: "s-1" }, op: "task.create", id: "t-0000000a", data: { title: "From an agent" } });
    assert.deepEqual(readTasks(home).tasks[0]?.createdBy, { kind: "agent", id: "s-1" });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
