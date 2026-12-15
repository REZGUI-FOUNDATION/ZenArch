// Task P5-019: the report carries each session's cost cell; the Markdown says it is an estimate.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { sessionCost } from "../src/core/cost.ts";
import { Journal } from "../src/core/journal.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";
import { currentSitrep } from "../src/server/source.ts";
import { saveSessionLine } from "../src/sensors/statusline.mjs";

const at = new Date("2026-12-15T10:00:00Z");
function home(): string {
  const h = mkdtempSync(path.join(tmpdir(), "zen-sitrep-cost-"));
  const j = new Journal(h);
  for (const s of ["paid", "none"]) {
    j.append("hook.session-start", { session_id: s, cwd: `/w/${s}` }, { source: "claude-code", at });
    j.append("hook.user-prompt-submit", { session_id: s, prompt: "x" }, { source: "claude-code", at });
  }
  return h;
}

describe("cost in the situation report (P5-019)", () => {
  it("each session has its cell; Markdown labels a recorded value as an estimate", () => {
    const h = home();
    const s = buildSitrep(new Journal(h).readAll().records, { from: new Date(at.getTime() - 60_000), to: at, costOf: (id) => sessionCost(id === "paid" ? { costUsd: 1.234 } : undefined) });
    const by = Object.fromEntries(s.sessions.map((x) => [x.session, x.cost]));
    assert.deepEqual(by["paid"], { recorded: true, value: 1.234, unit: "USD", kind: "estimate", source: "Claude Code status line (list price estimate)" });
    assert.deepEqual(by["none"], { recorded: false, reason: "no status line from this session yet" });
    const md = sitrepMarkdown(s);
    assert.match(md, /cost about \$1\.23 \(estimate at list price, not a bill\)/);
    assert.equal((md.match(/cost about/g) ?? []).length, 1);
  });

  it("the server reads the saved status line of each session", () => {
    const h = home();
    saveSessionLine(h, "paid", { costUsd: 0.5 }, at);
    const s = currentSitrep(h, new Date(at.getTime() + 1000));
    assert.equal(s.sessions.find((x) => x.session === "paid")?.cost?.recorded, true);
    assert.equal(s.sessions.find((x) => x.session === "none")?.cost?.recorded, false);
  });
});
