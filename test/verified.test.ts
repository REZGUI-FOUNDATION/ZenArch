// P6-158: docs/VERIFIED.md is what docs/verified.json makes; nothing reads "tried live" without a date and evidence.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

import { load, problems, releaseTable, render, stale } from "../scripts/verified.mjs";
import type { Verified } from "../scripts/verified.mjs";

const ok = () => true;
const base = (extra: Record<string, unknown>): Verified => ({ features: [{ id: "a", name: "A", state: "tested", tests: ["x.test.ts"], ...extra }] as Verified["features"] });

test("the page and the json agree, and the real data is sound", () => {
  assert.deepEqual(stale(), [], "run: node scripts/verified.mjs");
  assert.equal(spawnSync(process.execPath, ["scripts/verified.mjs", "--check"], { encoding: "utf8" }).status, 0);
  assert.deepEqual(problems(load()), []);
});

test("a stale page, a missing page and a broken json are all refused; line endings do not matter", () => {
  const json = JSON.stringify(load());
  assert.equal(stale(() => json, () => "old").length, 1);
  assert.equal(stale(() => json, () => { throw new Error("missing"); }).length, 1);
  assert.equal(stale(() => "{", () => "").length, 1);
  assert.deepEqual(stale(() => json, () => render().replace(/\n/g, "\r\n")), []);
});

test("live needs a date and evidence; a date or evidence on another state is refused", () => {
  assert.deepEqual(problems(base({}), ok), []);
  assert.deepEqual(problems(base({ state: "live", date: "2026-12-16", evidence: "docs/decisions.md" }), ok), []);
  assert.deepEqual(problems(base({ state: "live", date: "2026-12-16", evidence: "https://example.org/run/1" }), ok), []);
  assert.equal(problems(base({ state: "live", evidence: "docs/decisions.md" }), ok).length, 1, "no date");
  assert.equal(problems(base({ state: "live", date: "16/12/2026", evidence: "docs/decisions.md" }), ok).length, 1, "wrong date shape");
  assert.equal(problems(base({ state: "live", date: "2026-12-16" }), ok).length, 1, "no evidence");
  assert.equal(problems(base({ state: "live", date: "2026-12-16", evidence: "docs/none.md" }), (p) => p !== "docs/none.md").length, 1, "evidence file missing");
  assert.equal(problems(base({ date: "2026-12-16" }), ok).length, 1, "a tested feature with a date");
});

test("a tested feature names its tests, they must exist, ids are unique, the state is known", () => {
  assert.equal(problems(base({ tests: [] }), ok).length, 1);
  assert.equal(problems(base({}), () => false).length, 1);
  assert.equal(problems(base({ state: "built", tests: [] }), ok).length, 0);
  assert.equal(problems(base({ state: "maybe" }), ok).length, 1);
  const twice = { features: [...base({}).features, ...base({}).features] };
  assert.equal(problems(twice, ok).length, 1);
});

test("the release table says how many of each state and one line per feature", () => {
  const data = load();
  const table = releaseTable(data);
  assert.equal(table.split("\n").filter((l) => l.startsWith("| ")).length, data.features.length + 2);
  const live = data.features.filter((f) => f.state === "live");
  assert.ok(live.length > 0 && live.every((f) => table.includes(`| ${f.name} | tried live | ${f.date} |`)));
});
