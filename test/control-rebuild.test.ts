// Milestone M3-G (P3-011): rebuilding the index loses no control record. The control state lives in
// <home>/control/ and is never read or written by the index; this test proves it byte for byte.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendRecord, readDoc, readRecords, writeDoc } from "../src/core/control.ts";
import { EventIndex } from "../src/core/index-db.ts";
import { Journal } from "../src/core/journal.ts";

/** Every file under the control folder with its bytes, by relative path. */
function snapshot(home: string): Record<string, string> {
  const dir = path.join(home, "control");
  return Object.fromEntries(readdirSync(dir, { recursive: true }).map(String).filter((n) => statSync(path.join(dir, n)).isFile()).sort().map((n) => [n, readFileSync(path.join(dir, n), "base64")]));
}

test("deleting and rebuilding the index leaves every control record unchanged (milestone M3-G)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-m3g-"));
  try {
    const journal = new Journal(home);
    for (let i = 0; i < 5; i++) journal.append("session.status", { i }, { source: "test" });
    for (let i = 0; i < 20; i++) appendRecord(home, "tasks", { source: { kind: i % 2 === 0 ? "human" : "agent", id: `s-${i}` }, op: "task.create", id: `t-0000000${i % 10}`, data: { title: `Task ${i}` } });
    appendRecord(home, "locks", { source: { kind: "agent", id: "s-1" }, op: "lock.take", id: "a" });
    writeDoc(home, "limits", { v: 1, leads: 1 } as { v: number });
    const before = snapshot(home);

    const first = EventIndex.open(home);
    assert.deepEqual(first.rebuild(journal), { indexed: 5, bad: 0 });
    first.close();
    for (const f of ["index.db", "index.db-wal", "index.db-shm"]) rmSync(path.join(home, f), { force: true });
    assert.equal(existsSync(path.join(home, "index.db")), false);

    const again = EventIndex.open(home);
    try {
      assert.deepEqual(again.rebuild(journal), { indexed: 5, bad: 0 });
    } finally {
      again.close();
    }
    assert.deepEqual(snapshot(home), before, "the control folder is byte for byte the same");
    assert.equal(readRecords(home, "tasks").records.length, 20);
    assert.deepEqual(readRecords(home, "locks").problems, []);
    assert.deepEqual(readDoc(home, "limits"), { v: 1, leads: 1 });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
