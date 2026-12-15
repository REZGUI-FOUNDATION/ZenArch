// Chaos test (task P4-052, design docs/design/P4-008-chaos.md): a corrupt or deleted index is rebuilt
// from the journal and answers the same as before.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { EventIndex } from "../src/core/index-db.ts";
import { Journal } from "../src/core/journal.ts";

function filled(): { home: string; journal: Journal } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-chaos-index-"));
  const journal = new Journal(home);
  for (let i = 0; i < 5; i++) journal.append("test.event", { i }, { at: new Date(Date.UTC(2026, 11, 14 + (i % 2), 10, i)) });
  return { home, journal };
}

function snapshot(home: string, journal: Journal): { ids: string[]; recreated: boolean } {
  const { index, recreated } = EventIndex.openAndRebuild(home, journal);
  try {
    return { ids: index.query().map((r) => r.id), recreated };
  } finally {
    index.close();
  }
}

describe("a corrupt or deleted index (P4-052, milestone M4-H)", () => {
  it("garbage in index.db is replaced and the answers are the same", () => {
    const { home, journal } = filled();
    const before = snapshot(home, journal);
    assert.equal(before.ids.length, 5);
    assert.equal(before.recreated, false);
    writeFileSync(path.join(home, "index.db"), "this is not a database ".repeat(200));
    const after = snapshot(home, journal);
    assert.equal(after.recreated, true);
    assert.deepEqual(after.ids, before.ids);
  });

  it("a deleted index.db is built again with the same answers", () => {
    const { home, journal } = filled();
    const before = snapshot(home, journal);
    rmSync(path.join(home, "index.db"), { force: true });
    assert.deepEqual(snapshot(home, journal).ids, before.ids);
  });
});
