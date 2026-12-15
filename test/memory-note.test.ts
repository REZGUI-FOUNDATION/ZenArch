import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_NOTE_BYTES, type Note, parseNote, printNote, zenarchMeta } from "../src/core/memory-note.ts";

const text = [
  "---",
  "zenarch: 1",
  "id: n-1a2b3c4d",
  'title: "Deploy: project A"',
  "updated: 2026-12-15T10:00:00.000Z",
  "author: agent:session-42",
  "sources:",
  "  - audit:1203",
  "  - receipt:r-9f8e7d6c",
  "---",
  "## Facts",
  "- The deploy needs a VPN [src:1]",
  "",
].join("\n");

describe("memory notes (P8-003)", () => {
  it("reads front matter and the body", () => {
    const parsed = parseNote(text);
    assert.ok(parsed.ok);
    assert.deepEqual(parsed.note.meta, {
      zenarch: 1,
      id: "n-1a2b3c4d",
      title: "Deploy: project A",
      updated: "2026-12-15T10:00:00.000Z",
      author: "agent:session-42",
      sources: ["audit:1203", "receipt:r-9f8e7d6c"],
    });
    assert.equal(parsed.note.body, "## Facts\n- The deploy needs a VPN [src:1]\n");
    assert.ok(zenarchMeta(parsed.note.meta).ok);
  });

  it("prints what it reads, byte for byte, and round-trips odd strings", () => {
    const parsed = parseNote(text);
    assert.ok(parsed.ok);
    assert.equal(printNote(parsed.note), text);
    const odd: Note = { meta: { a: 'say "hi" \\ there', b: "12", c: "", d: ["x: y", " lead"], e: 3.5 }, body: "text" };
    const again = parseNote(printNote(odd));
    assert.ok(again.ok);
    assert.deepEqual(again.note.meta, odd.meta, "a number-looking string is quoted, so it stays a string");
  });

  it("treats a file with no front matter as a plain note", () => {
    assert.deepEqual(parseNote("# Hello\n"), { ok: true, note: { meta: {}, body: "# Hello\n" } });
  });

  it("refuses shapes it does not know, with their line", () => {
    const bad = (fm: string): string[] => {
      const r = parseNote(`---\n${fm}\n---\nbody`);
      return r.ok ? [] : r.problems;
    };
    assert.deepEqual(bad("a: [1, 2]"), ['line 2: "a" is not a plain string or number']);
    assert.deepEqual(bad("a: {x: 1}"), ['line 2: "a" is not a plain string or number']);
    assert.deepEqual(bad("a:\n    nested: 1"), ['line 3: not a "key: value" line']);
    assert.deepEqual(bad("  - orphan"), ["line 2: not a list item of strings"]);
    assert.deepEqual(bad("a: 1\na: 2"), ['line 3: "a" is set twice']);
    assert.deepEqual(parseNote("---\na: 1\n"), { ok: false, problems: ["line 1: the front matter is not closed with ---"] });
    assert.equal(parseNote("x".repeat(MAX_NOTE_BYTES + 1)).ok, false);
  });

  it("checks the ZenArch fields", () => {
    const r = zenarchMeta({ zenarch: 2, id: "x", title: "", updated: "today", author: "robot", sources: "audit:1" });
    assert.equal(r.ok, false);
    assert.equal(r.ok ? 0 : r.problems.length, 6);
  });
});
