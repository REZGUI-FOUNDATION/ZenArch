import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { bySector, MAX_INDEX_BYTES, parseIndex } from "../src/core/registry-index.ts";

const entry = {
  name: "zenarch-plugin-example",
  version: "1.2.0",
  kind: "adapter-orchestrator",
  sector: "intelligence",
  summary: "Reads the status of an example agent company.",
  homepage: "https://example.org/plugin",
  tarball: "https://example.org/plugin-1.2.0.tgz",
  sha256: "a".repeat(64),
  license: "MIT",
  permissions: { fs: [], net: ["https://example.org (GET)"], exec: [], actions: [] },
  sensitivity: "S1",
  badge: "community",
  author: "example",
  added: "2026-12-15",
};
const index = (entries: unknown[]): string => JSON.stringify({ v: 1, updated: "2026-12-15", entries });

describe("registry index (P8-042)", () => {
  it("reads a good entry", () => {
    const r = parseIndex(index([entry]));
    assert.ok(r.ok);
    assert.equal(r.index.entries.length, 1);
    assert.deepEqual(r.index.refused, []);
  });

  it("refuses each bad field with its reason and keeps the good entries", () => {
    const bad = [
      { ...entry, sector: "finance" },
      { ...entry, tarball: "http://example.org/x.tgz" },
      { ...entry, sha256: "ABC" },
      { ...entry, kind: "virus" },
      { ...entry, version: "latest" },
      { ...entry, extra: true },
      { ...entry, badge: "popular" },
    ];
    const r = parseIndex(index([entry, ...bad]));
    assert.ok(r.ok);
    assert.equal(r.index.entries.length, 1);
    assert.equal(r.index.refused.length, bad.length);
    assert.match(r.index.refused[0] ?? "", /^entry 2 \(zenarch-plugin-example\): sector/);
    assert.match(r.index.refused[1] ?? "", /tarball: an https address/);
    assert.match(r.index.refused[5] ?? "", /extra/);
  });

  it("refuses the same name and version twice", () => {
    const r = parseIndex(index([entry, entry, { ...entry, version: "1.3.0" }]));
    assert.ok(r.ok);
    assert.equal(r.index.entries.length, 2);
    assert.match(r.index.refused[0] ?? "", /listed twice/);
  });

  it("refuses a file that is not an index", () => {
    assert.equal(parseIndex("not json").ok, false);
    assert.equal(parseIndex(JSON.stringify({ v: 2, updated: "2026-12-15", entries: [] })).ok, false);
    assert.equal(parseIndex(JSON.stringify({ v: 1, entries: [] })).ok, false);
    assert.equal(parseIndex(" ".repeat(MAX_INDEX_BYTES + 1)).ok, false);
  });

  it("sorts one sector and filters by badge", () => {
    const r = parseIndex(index([{ ...entry, name: "zz" }, { ...entry, name: "aa", badge: "checked" }, { ...entry, name: "mm", sector: "physical" }]));
    assert.ok(r.ok);
    assert.deepEqual(bySector(r.index, "intelligence").map((e) => e.name), ["aa", "zz"]);
    assert.deepEqual(bySector(r.index, "intelligence", "checked").map((e) => e.name), ["aa"]);
    assert.deepEqual(bySector(r.index, "physical").map((e) => e.name), ["mm"]);
  });
});
