import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { AuditLog, canonicalJson } from "../src/core/audit.ts";

const dirs: string[] = [];
function tempHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-audit-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const DAY1 = new Date("2026-05-01T10:00:00Z");
const fileFor = (home: string, day: string) => path.join(home, "audit", `${day}.jsonl`);

/** A log with five entries on one day. */
function filled() {
  const home = tempHome();
  const log = new AuditLog(home);
  for (let i = 0; i < 5; i++) {
    log.append({ actor: "board", action: "plugin.enable", target: `p${i}`, detail: { i, b: 1, a: [1, 2] } }, { at: DAY1 });
  }
  return { home, log, file: fileFor(home, "2026-05-01") };
}

describe("canonicalJson", () => {
  test("key order does not matter, array order does", () => {
    assert.equal(canonicalJson({ b: 1, a: { d: 1, c: [3, 2] } }), canonicalJson({ a: { c: [3, 2], d: 1 }, b: 1 }));
    assert.equal(canonicalJson({ b: 1, a: [3, 2] }), '{"a":[3,2],"b":1}');
    assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
  });

  test("throws on values JSON cannot hold", () => {
    for (const bad of [undefined, 1n, () => 1, Number.NaN, Infinity, new Date(), { a: undefined }]) {
      assert.throws(() => canonicalJson(bad));
    }
  });
});

describe("audit log", () => {
  test("a chain of entries verifies, starting from 64 zeros", () => {
    const { log, file } = filled();
    assert.deepEqual(log.verify(), { ok: true, count: 5 });
    const first = JSON.parse(readFileSync(file, "utf8").split("\n")[0] as string);
    assert.equal(first.seq, 1);
    assert.equal(first.prev, "0".repeat(64));
  });

  test("an empty log verifies with count 0", () => {
    assert.deepEqual(new AuditLog(tempHome()).verify(), { ok: true, count: 0 });
  });

  test("editing a detail fails at that line", () => {
    const { log, file } = filled();
    const lines = readFileSync(file, "utf8").split("\n");
    lines[2] = (lines[2] as string).replace('"i":2', '"i":9');
    writeFileSync(file, lines.join("\n"));
    const result = log.verify();
    assert.deepEqual(result, { ok: false, count: 2, day: "2026-05-01", line: 3, reason: "hash does not match the content" });
  });

  test("deleting a middle line fails", () => {
    const { log, file } = filled();
    const lines = readFileSync(file, "utf8").split("\n");
    lines.splice(2, 1);
    writeFileSync(file, lines.join("\n"));
    const result = log.verify();
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.line, 3);
  });

  test("reordering lines fails", () => {
    const { log, file } = filled();
    const lines = readFileSync(file, "utf8").split("\n");
    [lines[1], lines[2]] = [lines[2] as string, lines[1] as string];
    writeFileSync(file, lines.join("\n"));
    const result = log.verify();
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.line, 2);
  });

  test("a new instance on the same home continues seq and prev", () => {
    const { home, log } = filled();
    const next = new AuditLog(home).append({ actor: "board", action: "x.y" }, { at: DAY1 });
    assert.equal(next.seq, 6);
    assert.equal(next.target, undefined);
    assert.deepEqual(log.verify(), { ok: true, count: 6 });
  });

  test("the chain continues across two days", () => {
    const { home } = filled();
    const log = new AuditLog(home);
    const e = log.append({ actor: "a", action: "b.c" }, { at: new Date("2026-05-02T00:00:00Z") });
    assert.equal(e.seq, 6);
    assert.deepEqual(log.verify(), { ok: true, count: 6 });
    const log2 = new AuditLog(home);
    assert.equal(log2.append({ actor: "a", action: "b.c" }, { at: new Date("2026-05-02T01:00:00Z") }).seq, 7);
    assert.deepEqual(log2.verify(), { ok: true, count: 7 });
  });

  test("going back in time is refused", () => {
    const { log } = filled();
    assert.throws(() => log.append({ actor: "a", action: "b.c" }, { at: new Date("2026-04-30T00:00:00Z") }), /back in time/);
  });

  test("append refuses when the tail is corrupt, and verify reports it", () => {
    const { home, file } = filled();
    appendFileSync(file, '{"v":1,"seq":6');
    const log = new AuditLog(home);
    assert.throws(() => log.append({ actor: "a", action: "b.c" }, { at: DAY1 }), /tail is broken/);
    const result = log.verify();
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "torn last line");
  });

  test("append refuses when the last line was edited", () => {
    const { home, file } = filled();
    writeFileSync(file, readFileSync(file, "utf8").trimEnd().replace('"p4"', '"p9"') + "\n");
    assert.throws(() => new AuditLog(home).append({ actor: "a", action: "b.c" }, { at: DAY1 }), /tail is broken/);
  });
});
