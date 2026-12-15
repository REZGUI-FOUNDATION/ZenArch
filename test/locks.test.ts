import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { LEASE_MS, listLocks, lockDir, lockName, lockState, parseLock, releaseLock, takeLock } from "../src/sensors/locks.mjs";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-locks-"));
const t0 = new Date("2026-12-15T10:00:00Z");
const later = (ms: number): Date => new Date(t0.getTime() + ms);
// On a loaded machine takeLock may give up with "busy" (the hook then fails open). A racer asks again, so the
// tests still count exactly one winner.
const PATIENT = `const patient = (take) => { for (;;) { try { return take(); } catch (e) { if (!/busy/.test(String(e))) throw e; } } };`;

test("one holder at a time; the holder renews; another is refused until release", () => {
  const home = tmp();
  const file = path.join(home, "project", "a.ts");
  try {
    const a = takeLock(home, file, "session-a", t0);
    assert.equal(a.ok, true);
    assert.equal(a.ok && a.renewed, false);
    assert.equal(a.lock?.until, later(LEASE_MS).toISOString());
    const b = takeLock(home, file, "session-b", later(1000));
    assert.equal(b.ok, false);
    assert.equal(b.lock?.holder, "session-a", "the refusal says who holds it");
    const renew = takeLock(home, file, "session-a", later(60_000));
    assert.equal(renew.ok && renew.renewed, true);
    assert.equal(renew.lock?.taken, t0.toISOString(), "renewal keeps the first time");
    assert.equal(renew.lock?.until, later(60_000 + LEASE_MS).toISOString());
    assert.equal(releaseLock(home, file, "session-b"), false, "only the holder releases");
    assert.equal(releaseLock(home, file, "session-a"), true);
    assert.equal(takeLock(home, file, "session-b", later(70_000)).ok, true);
    if (process.platform !== "win32") assert.equal(statSync(lockDir(home)).mode & 0o777, 0o700);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an expired or broken lock is taken over once, and no stale file is left", () => {
  const home = tmp();
  const file = path.join(home, "b.ts");
  try {
    takeLock(home, file, "session-a", t0);
    const over = takeLock(home, file, "session-b", later(LEASE_MS + 1));
    assert.equal(over.ok, true);
    assert.equal(over.lock?.holder, "session-b");
    assert.equal(takeLock(home, file, "session-a", later(LEASE_MS + 2)).ok, false, "the old holder is now refused");
    writeFileSync(path.join(lockDir(home), lockName(file)), "{broken");
    assert.equal(takeLock(home, file, "session-c", later(LEASE_MS + 3)).ok, true, "a broken lock counts as expired");
    assert.deepEqual(readdirSync(lockDir(home)), [lockName(file)]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("list, a human release, and the pure helpers", () => {
  const home = tmp();
  try {
    takeLock(home, path.join(home, "z.ts"), "s1", t0);
    takeLock(home, path.join(home, "a.ts"), "s2", t0);
    assert.deepEqual(listLocks(home, later(1)).map((l) => path.basename(l.path)), ["a.ts", "z.ts"]);
    assert.deepEqual(listLocks(home, later(LEASE_MS)), [], "expired locks are not listed");
    assert.equal(releaseLock(home, path.join(home, "z.ts")), true, "no holder: the human's release");
    assert.deepEqual(listLocks(tmp()), []);
    assert.equal(lockName("/x/A.ts", "win32"), lockName("/x/a.ts", "win32"));
    assert.notEqual(lockName("/x/A.ts", "linux"), lockName("/x/a.ts", "linux"));
    assert.equal(lockState(undefined, "s", t0), "free");
    assert.equal(parseLock('{"path":"p","holder":"h","taken":"t","until":"nope"}'), undefined);
    assert.throws(() => takeLock(home, "x", ""), /invalid holder/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("eight processes race for one expired lock: exactly one wins", async () => {
  const home = tmp();
  const file = path.join(home, "p", "race.ts");
  const mod = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "sensors", "locks.mjs");
  try {
    takeLock(home, file, "old", new Date("2020-01-01T00:00:00Z")); // expired long ago at the real clock
    const code = `import { takeLock } from ${JSON.stringify(pathToFileURL(mod).href)};` +
      `${PATIENT} process.stdout.write(String(patient(() => takeLock(process.argv[1], process.argv[2], process.argv[3])).ok));`;
    const run = (holder: string): Promise<string> =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ["--input-type=module", "-e", code, home, file, holder]);
        let out = "";
        child.stdout.on("data", (c: Buffer) => (out += c.toString()));
        child.on("error", reject);
        child.on("close", () => resolve(out));
      });
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => run(`racer-${i}`)));
    assert.equal(results.filter((r) => r === "true").length, 1, results.join(","));
    assert.equal(results.filter((r) => r === "false").length, 7);
    assert.deepEqual(readdirSync(lockDir(home)).filter((n) => !n.endsWith(".json")), [], "no temp or stale file is left");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("four threads start together on each of 100 expired locks: one winner every time", async () => {
  const home = tmp();
  const threads = 4;
  const rounds = 100;
  const mod = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "sensors", "locks.mjs")).href;
  const file = (r: number): string => path.join(home, "p", `f${r}.ts`);
  try {
    for (let r = 0; r < rounds; r++) takeLock(home, file(r), "old", new Date("2020-01-01T00:00:00Z"));
    const gate = new Int32Array(new SharedArrayBuffer(4));
    const wins = new Int32Array(new SharedArrayBuffer(4 * rounds));
    const code = `${PATIENT} const { workerData: d } = require("node:worker_threads");
      import(d.mod).then(({ takeLock }) => {
        d.files.forEach((f, r) => {
          Atomics.add(d.gate, 0, 1);
          while (Atomics.load(d.gate, 0) < (r + 1) * d.threads) {}
          if (patient(() => takeLock(d.home, f, d.holder)).ok) Atomics.add(d.wins, r, 1);
        });
      });`;
    const files = Array.from({ length: rounds }, (_, r) => file(r));
    const errors: string[] = [];
    await Promise.all(Array.from({ length: threads }, (_, i) => new Promise<void>((resolve) => {
      const w = new Worker(code, { eval: true, workerData: { mod, home, files, gate, wins, threads, holder: `thread-${i}` } });
      w.on("error", (e) => {
        errors.push(String(e));
        Atomics.add(gate, 0, threads * rounds); // let the others finish
      });
      w.on("exit", () => resolve());
    })));
    assert.deepEqual({ errors, notOneWinner: [...wins].filter((n) => n !== 1) }, { errors: [], notOneWinner: [] });
    assert.equal(readdirSync(lockDir(home)).length, rounds, "no temp or guard file is left");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a guard left by a process that died does not block a take-over for good", () => {
  const home = tmp();
  const file = path.join(home, "c.ts");
  try {
    takeLock(home, file, "session-a", t0);
    const guard = path.join(lockDir(home), `${lockName(file)}.guard`);
    writeFileSync(guard, "");
    assert.throws(() => takeLock(home, file, "session-b", later(LEASE_MS + 1)), /busy/, "a fresh guard is respected");
    utimesSync(guard, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
    assert.equal(takeLock(home, file, "session-b", later(LEASE_MS + 1)).ok, true);
    assert.deepEqual(readdirSync(lockDir(home)), [lockName(file)]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
