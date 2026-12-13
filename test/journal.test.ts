import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { Journal } from "../src/core/journal.ts";
import { PathOutsideRootError, resolveInside } from "../src/core/paths.ts";

const dirs: string[] = [];
function tempHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-journal-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("journal", () => {
  test("append then read gives the same records", () => {
    const journal = new Journal(tempHome());
    const a = journal.append("plugin.enabled", { name: "x" }, { source: "core" });
    const b = journal.append("plugin.disabled", [1, null, "two"]);
    const { records, bad } = journal.readAll();
    assert.deepEqual(bad, []);
    assert.deepEqual(records, [a, b]);
    assert.equal(a.source, "core");
    assert.equal(b.source, undefined);
    assert.notEqual(a.id, b.id);
  });

  test("the day is the UTC day", () => {
    const journal = new Journal(tempHome());
    journal.append("a.b", 1, { at: new Date("2026-12-12T23:59:59.999Z") });
    journal.append("a.b", 2, { at: new Date("2026-12-13T00:00:00.000Z") });
    assert.deepEqual(journal.days(), ["2026-12-12", "2026-12-13"]);
    assert.deepEqual(journal.read("2026-12-12").records.map((r) => r.data), [1]);
    assert.deepEqual(journal.read("2026-12-13").records.map((r) => r.data), [2]);
    assert.deepEqual(journal.readAll().records.map((r) => r.data), [1, 2]);
  });

  test("days() ignores other names and a missing folder gives no days", () => {
    const home = tempHome();
    const journal = new Journal(home);
    assert.deepEqual(journal.days(), []);
    journal.append("a.b", 1, { at: new Date("2026-01-02T00:00:00Z") });
    writeFileSync(path.join(home, "events", "notes.txt"), "x");
    writeFileSync(path.join(home, "events", "2026-1-2.jsonl"), "x");
    assert.deepEqual(journal.days(), ["2026-01-02"]);
  });

  test("a torn last line is skipped and reported", () => {
    const home = tempHome();
    const journal = new Journal(home);
    const at = new Date("2026-03-04T10:00:00Z");
    const good = journal.append("a.b", "ok", { at });
    appendFileSync(path.join(home, "events", "2026-03-04.jsonl"), '{"v":1,"id":"half');
    const { records, bad } = journal.read("2026-03-04");
    assert.deepEqual(records, [good]);
    assert.deepEqual(bad, [{ day: "2026-03-04", line: 2, reason: "torn last line" }]);
  });

  test("garbage and invalid lines in the middle are reported, the rest is kept", () => {
    const home = tempHome();
    const journal = new Journal(home);
    const at = new Date("2026-03-04T10:00:00Z");
    const first = journal.append("a.b", 1, { at });
    const file = path.join(home, "events", "2026-03-04.jsonl");
    appendFileSync(file, "not json\n");
    appendFileSync(file, `${JSON.stringify({ v: 1, id: "x", ts: "2026-03-04T10:00:00.000Z", type: "Bad Type", data: 1 })}\n`);
    appendFileSync(file, `${JSON.stringify({ v: 1, id: "x", ts: "2026-03-04T10:00:00.000Z", type: "a.b" })}\n`);
    const last = journal.append("a.c", 3, { at });
    const { records, bad } = journal.read("2026-03-04");
    assert.deepEqual(records, [first, last]);
    assert.deepEqual(bad.map((b) => b.line), [2, 3, 4]);
    assert.equal(bad[0]?.reason, "not valid JSON");
  });

  test("bad type names are rejected and nothing is written", () => {
    const home = tempHome();
    const journal = new Journal(home);
    for (const type of ["nodot", "Upper.case", "a..b", "a.b c", ""]) {
      assert.throws(() => journal.append(type, 1), /area\.action/);
    }
    assert.deepEqual(journal.days(), []);
  });

  test("data that JSON cannot hold is rejected", () => {
    const journal = new Journal(tempHome());
    assert.throws(() => journal.append("a.b", undefined), /JSON-serialisable/);
    assert.throws(() => journal.append("a.b", () => 1), /JSON-serialisable/);
    assert.throws(() => journal.append("a.b", { n: 1n }), TypeError);
    assert.deepEqual(journal.days(), []);
  });

  test("a bad day name is refused and files stay under home", () => {
    const home = tempHome();
    const journal = new Journal(home);
    assert.throws(() => journal.read("../../etc/passwd"), /YYYY-MM-DD/);
    journal.append("a.b", 1);
    const file = resolveInside(home, `events/${journal.days()[0]}.jsonl`);
    assert.ok(file.startsWith(path.resolve(home) + path.sep));
    assert.equal(readFileSync(file, "utf8").split("\n").length, 2);
    assert.throws(() => resolveInside(home, "../events"), PathOutsideRootError);
  });
});
