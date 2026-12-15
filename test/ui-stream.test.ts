import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSitrep } from "../ui/src/lib/api.ts";
import type { Sitrep } from "../ui/src/lib/api.ts";
import { INITIAL, reduce, waited } from "../ui/src/lib/stream.ts";

const pic = (to: string): Sitrep => ({ from: "2026-12-13T00:00:00.000Z", to, sessions: [], needsYou: [], agents: [], autoRuns: [], contacts: [], quota: { recorded: false, why: "test" } });
const A = pic("2026-12-13T10:00:00.000Z");
const B = pic("2026-12-13T10:00:05.000Z");
const C = pic("2026-12-13T10:00:09.000Z");

test("the stream keeps the newest id: an old or repeated message never wins", () => {
  let s = reduce(INITIAL, { type: "open" });
  s = reduce(s, { type: "message", id: 2, sitrep: B, at: 2 });
  assert.equal(reduce(s, { type: "message", id: 1, sitrep: A, at: 3 }), s);
  assert.equal(reduce(s, { type: "message", id: 2, sitrep: C, at: 3 }), s);
  assert.equal(reduce(s, { type: "message", id: Number(""), sitrep: C, at: 3 }).sitrep, B);
  assert.equal(reduce(s, { type: "message", id: 3, sitrep: C, at: 3 }).sitrep, C);
});

test("the first fetch never replaces a picture the stream already gave", () => {
  const s = reduce(reduce(INITIAL, { type: "open" }), { type: "message", id: 1, sitrep: B, at: 1 });
  assert.equal(reduce(s, { type: "snapshot", sitrep: A, at: 2 }).sitrep, B);
  assert.equal(reduce(INITIAL, { type: "snapshot", sitrep: A, at: 2 }).sitrep, A);
});

test("a new connection starts a new count but keeps the picture", () => {
  let s = reduce(reduce(INITIAL, { type: "open" }), { type: "message", id: 9, sitrep: B, at: 1 });
  s = reduce(s, { type: "error", at: 5 });
  assert.equal(s.status, "lost");
  assert.equal(s.sitrep, B);
  s = reduce(s, { type: "open" });
  assert.deepEqual([s.status, s.lastId, s.sitrep, s.lostAt], ["live", 0, B, undefined]);
  assert.equal(reduce(s, { type: "message", id: 1, sitrep: C, at: 6 }).sitrep, C);
});

test("a denied link stays denied until the page is opened again", () => {
  const s = reduce(INITIAL, { type: "denied" });
  assert.equal(reduce(s, { type: "error", at: 1 }).status, "denied");
});

test("waiting time ticks while live and stops at the loss as a lower bound", () => {
  const item = { session: "s1", reason: "permission" as const, since: "2026-12-13T10:00:00.000Z", waitingMs: 60_000 };
  const live = reduce(reduce(INITIAL, { type: "open" }), { type: "message", id: 1, sitrep: A, at: 1_000 });
  assert.deepEqual(waited(item, live, 31_000), { ms: 90_000, atLeast: false });
  const lost = reduce(live, { type: "error", at: 11_000 });
  assert.deepEqual(waited(item, lost, 500_000), { ms: 70_000, atLeast: true });
});

test("parseSitrep refuses what is not a report", () => {
  assert.equal(parseSitrep("not json"), undefined);
  assert.equal(parseSitrep(`{"from":"a"}`), undefined);
  assert.deepEqual(parseSitrep(JSON.stringify(A)), A);
});
