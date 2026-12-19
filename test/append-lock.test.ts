import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import { LOCK_STALE_MS, LockBusy, lockOwner, pidAlive, withAppendLock } from "../src/core/append-lock.ts";
import { AuditLog } from "../src/core/audit.ts";
import { readRecords } from "../src/core/control.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-lock-"));
const src = (f: string): string => pathToFileURL(path.resolve(import.meta.dirname, "..", "src", "core", f)).href;

// One writer process: `count` task records and `count` audit entries, as the server and a CLI command would.
const child = (home: string, tag: string, count: number): Promise<number> => {
  const code = `
    const { appendRecord } = await import(${JSON.stringify(src("control.ts"))});
    const { AuditLog } = await import(${JSON.stringify(src("audit.ts"))});
    const audit = new AuditLog(${JSON.stringify(home)});
    for (let i = 0; i < ${count}; i++) {
      appendRecord(${JSON.stringify(home)}, "tasks", { source: { kind: "automation" }, op: "task.create", id: "${tag}-" + i });
      audit.append({ actor: "test:${tag}", action: "stress", target: String(i) });
    }`;
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "ignore", "inherit"] });
    p.on("error", reject);
    p.on("exit", (c) => resolve(c ?? -1));
  });
};

test("two processes appending at once: no fork in the audit chain and no lost record", { timeout: 120_000 }, async () => {
  const home = tmp();
  try {
    const n = 300;
    const codes = await Promise.all([child(home, "a", n), child(home, "b", n)]);
    assert.deepEqual(codes, [0, 0], "no append was refused");
    const { records, problems } = readRecords(home, "tasks");
    assert.deepEqual(problems, []);
    assert.equal(records.length, 2 * n, "every record is there");
    assert.deepEqual(records.map((r) => r.seq), Array.from({ length: 2 * n }, (_, i) => i + 1));
    assert.equal(new Set(records.map((r) => r.id)).size, 2 * n);
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 2 * n });
    assert.equal(existsSync(path.join(home, "audit", "append.lock")), false, "the lock is released");
    assert.equal(existsSync(path.join(home, "control", "tasks.jsonl.lock")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a lock left by a process that is gone is taken over at once", () => {
  const home = tmp();
  const file = path.join(home, "x.lock");
  try {
    writeFileSync(file, "999999999 left"); // no such pid
    assert.equal(pidAlive(999999999), false);
    assert.equal(withAppendLock(file, () => "ran", 2000), "ran");
    assert.equal(existsSync(file), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a live owner's lock is waited for; an old one is taken over; a fresh one ends in LockBusy", () => {
  const home = tmp();
  const file = path.join(home, "x.lock");
  try {
    writeFileSync(file, `${process.ppid} other`); // a live process that is not us
    assert.throws(() => withAppendLock(file, () => "ran", 50), LockBusy);
    assert.equal(readFileSync(file, "utf8"), `${process.ppid} other`, "a fresh lock of a live owner is never removed");
    const old = (Date.now() - LOCK_STALE_MS - 5000) / 1000;
    utimesSync(file, old, old);
    assert.equal(withAppendLock(file, () => "ran", 2000), "ran");
    assert.equal(existsSync(file), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the lock is released when the work throws, and a nested lock of the same file goes through", () => {
  const home = tmp();
  const file = path.join(home, "x.lock");
  try {
    assert.throws(() => withAppendLock(file, () => { throw new Error("boom"); }), /boom/);
    assert.equal(existsSync(file), false);
    assert.equal(withAppendLock(file, () => withAppendLock(file, () => statSync(file).isFile())), true);
    assert.equal(lockOwner("12 abc"), 12);
    assert.equal(lockOwner(""), undefined, "a lock still being written has no owner yet");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an entry a few milliseconds behind the last one (another process's clock) keeps the chain in order", () => {
  const home = tmp();
  try {
    const audit = new AuditLog(home);
    const first = audit.append({ actor: "test:a", action: "skew" }, { at: new Date("2026-12-19T10:00:00.010Z") });
    const second = audit.append({ actor: "test:b", action: "skew" }, { at: new Date("2026-12-19T10:00:00.009Z") });
    assert.equal(second.ts, first.ts, "a 1 ms skew takes the last entry's time");
    assert.throws(() => audit.append({ actor: "test:c", action: "skew" }, { at: new Date("2026-12-19T09:59:50.000Z") }), /back in time/, "a real clock jump is still refused");
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 2 });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
