import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkFacts, factsOf, MAX_SOURCES, parseSource } from "../src/core/memory-facts.ts";

const UUID = "0b7c6a52-6f0e-4c1e-9a4b-2f1d3e4c5b6a";
const body = ["## Facts", "- The deploy needs a VPN [src:1]", "- Undone with git [src:1] [src:2]", "", "## Notes", "- not a fact, no source needed"].join("\n");

describe("memory facts (P8-004)", () => {
  it("reads the kinds of source and refuses the rest", () => {
    assert.deepEqual(parseSource("audit:12"), { kind: "audit", ref: "12" });
    assert.deepEqual(parseSource(`journal:${UUID}`), { kind: "journal", ref: UUID });
    assert.deepEqual(parseSource("receipt:r-9f8e7d6c"), { kind: "receipt", ref: "r-9f8e7d6c" });
    assert.deepEqual(parseSource("human:2026-12-15T10:00:00.000Z"), { kind: "human", ref: "2026-12-15T10:00:00.000Z" });
    assert.deepEqual(parseSource("https://example.org/a"), { kind: "url", ref: "https://example.org/a" });
    for (const bad of ["http://example.org", "audit:0", "audit:x", "journal:123", "receipt:r-1", "human:yesterday", "file:/etc/passwd", "javascript:alert(1)", ""]) {
      assert.equal(parseSource(bad), undefined, bad);
    }
  });

  it("finds facts only under the Facts heading", () => {
    const facts = factsOf(body);
    assert.deepEqual(facts.map((f) => [f.line, f.text, f.refs]), [
      [2, "The deploy needs a VPN", [1]],
      [3, "Undone with git", [1, 2]],
    ]);
  });

  it("passes a note whose every fact has a source that exists", () => {
    const result = checkFacts(body, ["audit:12", "receipt:r-9f8e7d6c"], { audit: (n) => n === 12, receipt: (id) => id === "r-9f8e7d6c" });
    assert.deepEqual(result.problems, []);
    assert.equal(result.ok, true);
  });

  it("refuses a fact with no source, a marker out of range and an unknown source", () => {
    const text = ["## Facts", "- no source here", "- too far [src:3]", "- [src:1]"].join("\n");
    const result = checkFacts(text, ["audit:12", "ftp://x"]);
    assert.equal(result.ok, false);
    assert.deepEqual(result.problems, [
      "source 2: not a known kind of source",
      "line 2: a fact needs a source [src:n]",
      "line 3: [src:3] names no source",
      "line 4: a fact has no text",
    ]);
  });

  it("refuses a source the lookups do not find, and leaves web addresses unchecked", () => {
    const text = "## Facts\n- a [src:1] [src:2] [src:3]";
    const result = checkFacts(text, ["audit:7", `journal:${UUID}`, "https://example.org"], { audit: () => false, journal: () => true });
    assert.deepEqual(result.problems, ["source 1: audit 7 not found"]);
  });

  it("refuses too many sources", () => {
    const sources = Array.from({ length: MAX_SOURCES + 1 }, (_, i) => `audit:${i + 1}`);
    assert.match(checkFacts("## Facts\n- a [src:1]", sources).problems[0] ?? "", /at most 20/);
  });
});
