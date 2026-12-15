import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { changeLife, readLife } from "../src/core/life.ts";

const human = { kind: "human" as const };

function setup(): { home: string; dir: string; done(): void } {
  const root = mkdtempSync(path.join(tmpdir(), "zen-life-"));
  const home = path.join(root, "home");
  const dir = path.join(root, "calendar");
  mkdirSync(home);
  mkdirSync(dir);
  writeFileSync(path.join(root, "inbox.mbox"), "");
  return { home, dir, done: () => rmSync(root, { recursive: true, force: true }) };
}

test("nothing is read until the human adds a source; each change is audited without its path", () => {
  const s = setup();
  try {
    assert.deepEqual(readLife(s.home), { calendars: [], mail: [] });
    const audits: unknown[] = [];
    assert.equal(changeLife(s.home, human, { op: "add", kind: "calendar", path: s.dir }, (e) => audits.push(e)), true);
    assert.equal(changeLife(s.home, human, { op: "add", kind: "mail", path: path.join(s.dir, "..", "inbox.mbox") }, (e) => audits.push(e)), true);
    assert.equal(changeLife(s.home, human, { op: "add", kind: "calendar", path: s.dir }), false, "already there");
    assert.deepEqual(readLife(s.home), { calendars: [s.dir], mail: [path.join(path.dirname(s.dir), "inbox.mbox")] });
    assert.deepEqual(audits, [{ action: "life.change", target: "calendar", detail: { op: "add" } }, { action: "life.change", target: "mail", detail: { op: "add" } }]);
    assert.ok(!JSON.stringify(audits).includes(s.dir));
    assert.equal(changeLife(s.home, human, { op: "remove", kind: "calendar", path: s.dir }), true);
    assert.deepEqual(readLife(s.home).calendars, []);
  } finally {
    s.done();
  }
});

test("an agent cannot change the sources, and writes nothing", () => {
  const s = setup();
  try {
    assert.throws(() => changeLife(s.home, { kind: "agent", id: "x" }, { op: "add", kind: "calendar", path: s.dir }), /only the human/);
    assert.equal(existsSync(path.join(s.home, "control", "life.json")), false);
  } finally {
    s.done();
  }
});

test("a relative, missing or wrong-kind source is refused", () => {
  const s = setup();
  try {
    assert.throws(() => changeLife(s.home, human, { op: "add", kind: "calendar", path: "calendar" }), /absolute/);
    assert.throws(() => changeLife(s.home, human, { op: "add", kind: "calendar", path: path.join(s.dir, "missing") }), /does not exist/);
    assert.throws(() => changeLife(s.home, human, { op: "add", kind: "calendar", path: path.join(s.dir, "..", "inbox.mbox") }), /folder/);
    assert.throws(() => changeLife(s.home, human, { op: "move", kind: "calendar", path: s.dir }), /add or remove/);
  } finally {
    s.done();
  }
});
