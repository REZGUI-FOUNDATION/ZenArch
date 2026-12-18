// The kept, incremental read of the newest day files (P6-163, audit 1.1): what it returns is always what a fresh read gives.
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, renameSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { forgetKept, MAX_FILES, readLines } from "../src/core/journal-tail.ts";
import { Journal } from "../src/core/journal.ts";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-tail-"));
  dirs.push(dir);
  return dir;
}
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
beforeEach(() => forgetKept());

/** Counts the lines parsed, so a test sees what was read again. */
function counting(): { parse: (t: string) => number | string; calls: () => number } {
  let n = 0;
  return { parse: (t) => { n += 1; const v = Number(t); return Number.isInteger(v) && t !== "" ? v : "bad"; }, calls: () => n };
}
const values = (r: { found: { value: number }[] }): number[] => r.found.map((f) => f.value);

describe("journal tail", () => {
  test("a second read parses only the added lines", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, "1\n2\n");
    const c = counting();
    assert.deepEqual(values(readLines(file, c.parse)), [1, 2]);
    appendFileSync(file, "3\n");
    const r = readLines(file, c.parse);
    assert.deepEqual(values(r), [1, 2, 3]);
    assert.deepEqual(r.found.map((f) => f.line), [1, 2, 3]);
    assert.equal(c.calls(), 3);
  });

  test("a torn last line is reported, not kept, and read whole later", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, "1\n2");
    const c = counting();
    const first = readLines(file, c.parse);
    assert.deepEqual(values(first), [1]);
    assert.equal(first.torn, 2);
    appendFileSync(file, "2\n4\n");
    const second = readLines(file, c.parse);
    assert.deepEqual(values(second), [1, 22, 4]);
    assert.equal(second.torn, undefined);
  });

  test("a cut file, a replaced file and a change before the read point are read again from the start", () => {
    const dir = tempDir();
    const file = path.join(dir, "a.jsonl");
    writeFileSync(file, "1\n2\n3\n");
    const c = counting();
    readLines(file, c.parse);
    truncateSync(file, 2);
    assert.deepEqual(values(readLines(file, c.parse)), [1]);
    writeFileSync(path.join(dir, "b.tmp"), "7\n8\n9\n10\n");
    renameSync(path.join(dir, "b.tmp"), file);
    assert.deepEqual(values(readLines(file, c.parse)), [7, 8, 9, 10]);
    writeFileSync(file, "5\n8\n9\n10\n11\n"); // same file, longer, but its start changed
    assert.deepEqual(values(readLines(file, c.parse)), [5, 8, 9, 10, 11]);
  });

  test("a missing file is empty and only the newest files are kept", () => {
    const dir = tempDir();
    const c = counting();
    assert.deepEqual(readLines(path.join(dir, "none.jsonl"), c.parse), { found: [], bad: [] });
    const files = Array.from({ length: MAX_FILES + 1 }, (_, i) => path.join(dir, `${i}.jsonl`));
    for (const f of files) { writeFileSync(f, "1\n"); readLines(f, c.parse); }
    const before = c.calls();
    readLines(files.at(-1)!, c.parse); // kept: nothing parsed
    assert.equal(c.calls(), before);
    readLines(files[0]!, c.parse); // dropped: parsed again
    assert.equal(c.calls(), before + 1);
  });

  test("the journal gives the same records, bad lines and line numbers as a fresh read across a day change", () => {
    const home = tempDir();
    const journal = new Journal(home);
    const day1 = new Date("2026-12-17T23:59:00.000Z");
    const day2 = new Date("2026-12-18T00:01:00.000Z");
    journal.append("test.one", { n: 1 }, { at: day1 });
    assert.equal(journal.readAll().records.length, 1);
    journal.append("test.two", { n: 2 }, { at: day2 });
    appendFileSync(path.join(home, "events", "2026-12-18.jsonl"), "not json\n{\"v\":1");
    journal.append("test.three", { n: 3 }, { at: day1 });
    const kept = journal.scan();
    forgetKept();
    assert.deepEqual(kept, journal.scan());
    assert.deepEqual(kept.found.map((f) => f.record.type), ["test.one", "test.three", "test.two"]);
  });
});
