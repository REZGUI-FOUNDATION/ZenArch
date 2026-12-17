// P6-143: docs/problems.md is made from the table, and the check of it runs here, so npm test fails when they differ.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

import { isCurrent, render } from "../scripts/problems-doc.mjs";
import { ALL_PROBLEMS } from "../src/core/problems.ts";

describe("docs/problems.md (P6-143)", () => {
  it("is what the table makes", () => assert.equal(isCurrent(), true, "run: node scripts/problems-doc.mjs"));

  it("has one row for each code, in the order of the table, with its sentence and its button", () => {
    const text = render();
    const rows = text.split("\n").filter((l) => l.startsWith("| `ZEN-"));
    assert.equal(rows.length, ALL_PROBLEMS.length);
    ALL_PROBLEMS.forEach((p, i) => {
      assert.ok(rows[i]!.startsWith(`| \`${p.code}\` | ${p.level} | ${p.sentence.en} | ${p.doing.en} | `), p.code);
    });
  });

  it("the check command exits 0 when current and 1 when it is not", () => {
    const run = spawnSync(process.execPath, ["scripts/problems-doc.mjs", "--check"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(isCurrent(() => "old text"), false);
    assert.equal(isCurrent(() => { throw new Error("missing"); }), false);
    assert.equal(isCurrent(() => render().replace(/\n/g, "\r\n")), true, "line endings do not matter");
  });
});
