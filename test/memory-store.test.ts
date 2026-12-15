import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import type { Note } from "../src/core/memory-note.ts";
import { MemoryRefused, readMemoryFolder, readMemoryNote, setMemoryFolder, writeMemoryNote } from "../src/core/memory-store.ts";

let home: string;
let vault: string;
const note = (title: string): Note => ({
  meta: { zenarch: 1, id: "n-1a2b3c4d", title, updated: "2026-12-15T10:00:00.000Z", author: "human", sources: ["audit:1"] },
  body: "## Facts\n- a fact [src:1]\n",
});

beforeEach(() => {
  home = realpathSync(mkdtempSync(path.join(tmpdir(), "zenarch-mem-home-")));
  vault = realpathSync(mkdtempSync(path.join(tmpdir(), "zenarch-mem-vault-")));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
  rmSync(vault, { recursive: true, force: true });
});

describe("memory store (P8-012)", () => {
  it("is off until the human picks a folder; an agent cannot pick it", () => {
    assert.equal(readMemoryFolder(home), undefined);
    assert.throws(() => writeMemoryNote(home, note("x")), MemoryRefused);
    assert.throws(() => setMemoryFolder(home, { kind: "agent", id: "s1" }, vault), MemoryRefused);
    assert.equal(readMemoryFolder(home), undefined);
    assert.equal(setMemoryFolder(home, { kind: "human" }, vault), vault);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.match(audit, /"action":"memory\.refused"[\s\S]*"action":"memory\.folder"/);
  });

  it("refuses a folder that is relative or missing", () => {
    assert.throws(() => setMemoryFolder(home, { kind: "human" }, "notes"));
    assert.throws(() => setMemoryFolder(home, { kind: "human" }, path.join(vault, "missing")));
  });

  it("writes only under ZenArch/ and reads the note back", () => {
    setMemoryFolder(home, { kind: "human" }, vault);
    const first = writeMemoryNote(home, note("First"));
    assert.equal(first.before, null);
    const file = path.join(vault, "ZenArch", "n-1a2b3c4d.md");
    assert.match(readFileSync(file, "utf8"), /title: First/);
    const second = writeMemoryNote(home, note("Second"));
    assert.equal(second.before, first.after);
    assert.match(second.previous ?? "", /title: First/);
    assert.equal(readMemoryNote(home, "n-1a2b3c4d")?.note.meta["title"], "Second");
  });

  it("never writes over a human edit, or over a file it did not write", () => {
    setMemoryFolder(home, { kind: "human" }, vault);
    writeMemoryNote(home, note("Mine"));
    const file = path.join(vault, "ZenArch", "n-1a2b3c4d.md");
    writeFileSync(file, readFileSync(file, "utf8") + "A line the human added.\n");
    assert.throws(() => writeMemoryNote(home, note("Theirs")), /changed outside ZenArch/);
    assert.match(readFileSync(file, "utf8"), /A line the human added/);
  });

  it("refuses a note without the ZenArch fields", () => {
    setMemoryFolder(home, { kind: "human" }, vault);
    assert.throws(() => writeMemoryNote(home, { meta: { title: "x" }, body: "" }), /not a ZenArch note/);
  });
});
