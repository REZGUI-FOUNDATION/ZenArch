import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { CursorStore, readNew } from "../src/adapters/claude-code/cursor.ts";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-cursor-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("readNew", () => {
  test("a torn last line is not consumed until it is complete", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, '{"a":1}\n{"b":2}\n{"c"');
    const first = readNew(file, undefined);
    assert.deepEqual(first.lines.map((l) => l.text), ['{"a":1}', '{"b":2}']);
    assert.equal(first.cursor.offset, Buffer.byteLength('{"a":1}\n{"b":2}\n'));
    appendFileSync(file, ":3}\n");
    const second = readNew(file, first.cursor);
    assert.deepEqual(second.lines.map((l) => l.text), ['{"c":3}']);
    assert.equal(second.lines[0]?.offset, first.cursor.offset);
    assert.equal(second.lines[0]?.bytes, 7);
  });

  test("nothing new gives no lines and the same cursor", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, "one\ntwo\n");
    const first = readNew(file, undefined);
    const again = readNew(file, first.cursor);
    assert.deepEqual(again.lines, []);
    assert.deepEqual(again.cursor, first.cursor);
    assert.equal(again.reset, false);
  });

  test("CRLF loses the carriage return and empty lines are dropped", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, "one\r\n\r\n\ntwo\r\n");
    const r = readNew(file, undefined);
    assert.deepEqual(r.lines.map((l) => l.text), ["one", "two"]);
    assert.equal(r.cursor.offset, Buffer.byteLength("one\r\n\r\n\ntwo\r\n"));
  });

  test("a multi-byte character split across chunks reads correctly", () => {
    const file = path.join(tempDir(), "a.jsonl");
    const text = "مرحبا بالعالم";
    writeFileSync(file, `${text}\nok\n`);
    const r = readNew(file, undefined, { chunkBytes: 4 });
    assert.deepEqual(r.lines.map((l) => l.text), [text, "ok"]);
    assert.equal(r.lines[0]?.bytes, Buffer.byteLength(text));
  });

  test("a file rewritten shorter resets to the start", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, "aaaa\nbbbb\ncccc\n");
    const first = readNew(file, undefined);
    writeFileSync(file, "x\n");
    const r = readNew(file, first.cursor);
    assert.equal(r.reset, true);
    assert.deepEqual(r.lines.map((l) => l.text), ["x"]);
  });

  test("an over-long line is skipped and counted", () => {
    const file = path.join(tempDir(), "a.jsonl");
    writeFileSync(file, `${"z".repeat(100)}\nshort\n`);
    const r = readNew(file, undefined, { maxLineBytes: 16, chunkBytes: 8 });
    assert.equal(r.skipped, 1);
    assert.deepEqual(r.lines.map((l) => l.text), ["short"]);
  });

  test("a missing file gives no lines and does not throw", () => {
    const r = readNew(path.join(tempDir(), "nope.jsonl"), undefined);
    assert.deepEqual(r.lines, []);
    assert.deepEqual(r.cursor, { offset: 0, size: 0 });
    const same = { offset: 5, size: 9 };
    assert.deepEqual(readNew(path.join(tempDir(), "nope.jsonl"), same).cursor, same);
  });
});

describe("CursorStore", () => {
  test("saved cursors are read back by a new store", () => {
    const home = tempDir();
    const store = new CursorStore(home);
    assert.equal(store.savedAt, undefined);
    store.set("/x/a.jsonl", { offset: 10, size: 12 });
    store.set("/x/b.jsonl", { offset: 0, size: 0 });
    store.delete("/x/b.jsonl");
    store.save();
    const again = new CursorStore(home);
    assert.deepEqual(again.files(), ["/x/a.jsonl"]);
    assert.deepEqual(again.get("/x/a.jsonl"), { offset: 10, size: 12 });
    assert.equal(typeof again.savedAt, "number");
  });

  test("corrupt or invalid files start empty without throwing", () => {
    for (const body of ["{not json", '{"v":1,"savedAt":1,"cursors":{"f":{"offset":-1,"size":0}}}', '{"v":1,"savedAt":1,"cursors":{"f":{"offset":1.5,"size":0}}}']) {
      const home = tempDir();
      new CursorStore(home).save();
      writeFileSync(path.join(home, "adapters", "claude-code", "cursors.json"), body);
      const store = new CursorStore(home);
      assert.deepEqual(store.files(), []);
      assert.equal(store.savedAt, undefined);
    }
  });

  test("the saved file is owner-only", { skip: process.platform === "win32" }, () => {
    const home = tempDir();
    const store = new CursorStore(home);
    store.save();
    const mode = statSync(path.join(home, "adapters", "claude-code", "cursors.json")).mode & 0o777;
    assert.equal(mode, 0o600);
  });
});
