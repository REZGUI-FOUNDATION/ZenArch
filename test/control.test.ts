import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendRecord, DamagedDocument, parseRecord, readDoc, readRecords, writeDoc } from "../src/core/control.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-control-"));
const human = { kind: "human" as const };

test("records get growing seq, a source and a time, and read back oldest first", () => {
  const home = tmp();
  try {
    assert.deepEqual(readRecords(home, "tasks"), { records: [], problems: [] }, "a missing log is empty");
    const a = appendRecord(home, "tasks", { source: human, op: "task.create", id: "t1", data: { title: "A" } }, new Date("2026-12-15T10:00:00Z"));
    const b = appendRecord(home, "tasks", { source: { kind: "automation", id: "r1" }, op: "task.move", id: "t1" });
    assert.deepEqual(a, { v: 1, seq: 1, ts: "2026-12-15T10:00:00.000Z", source: human, op: "task.create", id: "t1", data: { title: "A" } });
    assert.equal(b.seq, 2);
    assert.equal("data" in b, false);
    assert.deepEqual(readRecords(home, "tasks"), { records: [a, b], problems: [] });
    if (process.platform !== "win32") {
      assert.equal(statSync(path.join(home, "control", "tasks.jsonl")).mode & 0o777, 0o600);
      assert.equal(statSync(path.join(home, "control")).mode & 0o777, 0o700);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a torn last line is skipped and reported; the next record starts on its own line", () => {
  const home = tmp();
  try {
    appendRecord(home, "tasks", { source: human, op: "task.create", id: "t1" });
    const file = path.join(home, "control", "tasks.jsonl");
    appendFileSync(file, '{"v":1,"seq":2,"ts":"x","sou');
    const torn = readRecords(home, "tasks");
    assert.equal(torn.records.length, 1);
    assert.deepEqual(torn.problems, ["line 2: torn last line skipped"]);
    const next = appendRecord(home, "tasks", { source: human, op: "task.edit", id: "t1" });
    assert.equal(next.seq, 2);
    const after = readRecords(home, "tasks");
    assert.deepEqual(after.records.map((r) => r.seq), [1, 2]);
    assert.deepEqual(after.problems, ["line 2: not a valid record"], "the torn line is now in the middle, still reported");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bad middle lines and a seq that goes back are reported, never kept", () => {
  const home = tmp();
  try {
    appendRecord(home, "locks", { source: human, op: "lock.take", id: "a" });
    const file = path.join(home, "control", "locks.jsonl");
    const one = readFileSync(file, "utf8");
    appendFileSync(file, `not json\n${one}{"v":1,"seq":9,"ts":"t","source":{"kind":"robot"},"op":"x","id":"y"}\n`);
    const r = readRecords(home, "locks");
    assert.equal(r.records.length, 1);
    assert.deepEqual(r.problems, ["line 2: not a valid record", "line 3: seq 1 does not follow 1", "line 4: not a valid record"]);
    assert.equal(parseRecord('{"v":2,"seq":1,"ts":"t","source":{"kind":"human"},"op":"x","id":"y"}'), undefined);
    assert.equal(parseRecord('{"v":1,"seq":1.5,"ts":"t","source":{"kind":"human"},"op":"x","id":"y"}'), undefined);
    assert.throws(() => appendRecord(home, "locks", { source: { kind: "robot" } as never, op: "x", id: "y" }), /invalid source/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("documents are written whole; a crash before the rename leaves the old one", () => {
  const home = tmp();
  try {
    assert.equal(readDoc(home, "limits"), undefined);
    writeDoc(home, "limits", { v: 1, leads: 1 } as { v: number });
    assert.deepEqual(readDoc(home, "limits"), { v: 1, leads: 1 });
    // A crash after the temp file was written but before the rename: the reader still sees the old document.
    writeFileSync(path.join(home, "control", "limits.json.tmp"), '{"v":1,"leads":');
    assert.deepEqual(readDoc(home, "limits"), { v: 1, leads: 1 });
    writeDoc(home, "limits", { v: 1, leads: 2 } as { v: number });
    assert.deepEqual(readDoc(home, "limits"), { v: 1, leads: 2 });
    assert.deepEqual(readdirSync(path.join(home, "control"), { recursive: true }).map((n) => String(n).replaceAll(path.sep, "/")).sort(), ["last-good", "last-good/limits.json", "limits.json"], "no temp file is left");
    if (process.platform !== "win32") assert.equal(statSync(path.join(home, "control", "limits.json")).mode & 0o777, 0o600);
    writeFileSync(path.join(home, "control", "limits.json"), "{broken");
    assert.throws(() => readDoc(home, "limits"), DamagedDocument, "a broken document is damaged, not missing");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("names are fixed: no path, no dots, no capitals", () => {
  const home = tmp();
  try {
    for (const bad of ["../x", "a/b", "Tasks", "", "x.json", "-a", "a".repeat(33)]) {
      assert.throws(() => readRecords(home, bad), /invalid control name/, bad);
      assert.throws(() => writeDoc(home, bad, { v: 1 }), /invalid control name/, bad);
    }
    assert.equal(existsSync(path.join(home, "control")), false, "nothing was created");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
