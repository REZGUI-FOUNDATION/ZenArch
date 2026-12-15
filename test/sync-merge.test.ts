import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLogs } from "../src/core/sync-merge.ts";
import type { SyncRecord } from "../src/core/sync-merge.ts";
import { foldTasks } from "../src/core/tasks.ts";

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const human = { kind: "human" as const };
const rec = (seq: number, ts: string, op: string, id: string, data?: unknown, origin?: string): SyncRecord => ({ v: 1, seq, ts, source: human, op, id, ...(data === undefined ? {} : { data }), ...(origin ? { origin } : {}) });

const onA = [rec(1, "2026-12-15T10:00:00.000Z", "task.create", "t-1", { title: "Buy bread" })];
const onB = [rec(1, "2026-12-15T10:05:00.000Z", "task.create", "t-2", { title: "Call home" })];
const tag = (rs: SyncRecord[], origin: string) => rs.map((r) => ({ ...r, origin }));

test("two devices that exchange their records hold the same order and fold to the same tasks", () => {
  const a = mergeLogs(onA, tag(onB, B), A);
  const b = mergeLogs(onB, tag(onA, A), B);
  assert.equal(a.added, 1);
  assert.deepEqual(a.records.map((r) => r.id), ["t-1", "t-2"]);
  assert.deepEqual(b.records.map((r) => r.id), ["t-1", "t-2"]);
  assert.deepEqual(foldTasks(a.records).tasks, foldTasks(b.records).tasks);
  assert.deepEqual(foldTasks(a.records).tasks.map((t) => t.title), ["Buy bread", "Call home"]);
});

test("the same pack applied twice changes nothing", () => {
  const once = mergeLogs(onA, tag(onB, B), A);
  const twice = mergeLogs(once.records, tag(onB, B), A);
  assert.equal(twice.added, 0);
  assert.equal(twice.duplicates, 1);
  assert.deepEqual(twice.records, once.records);
});

test("equal sequence numbers from two devices are two records; a changed record under a held key is kept out", () => {
  const same = mergeLogs(onA, [{ ...onA[0]!, origin: B }], A);
  assert.equal(same.records.length, 2, "seq 1 of A and seq 1 of B");
  const changed = mergeLogs(same.records, [{ ...onA[0]!, origin: B, data: { title: "Forged" } }], A);
  assert.equal(changed.conflicts, 1);
  assert.equal(changed.records.length, 2);
});

test("a record with no origin or not a control record is refused", () => {
  const r = mergeLogs(onA, [onB[0], { ...onB[0], origin: "NOT-HEX" }, { nope: true }], A);
  assert.equal(r.refused, 3);
  assert.equal(r.records.length, 1);
  assert.throws(() => mergeLogs([], [], "x"), /hex/);
});
