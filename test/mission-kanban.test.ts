import test from "node:test";
import assert from "node:assert/strict";
import { parseKanban } from "../src/core/mission-kanban.ts";

const P = "missions/lims/kanban.md";

test("template: placeholders give no values, mission from the folder", () => {
  const md = `# Kanban — <mission>

## To claim
### T-01 <title>
- From: <agent>  To: <agent>
- Authority: <who>   Base: <commit sha ...>
- Review: <agent>, cycle 1/3
- Updated: <YYYY-MM-DD>

## In progress

## Done
`;
  const k = parseKanban(md, P);
  assert.equal(k.mission, "lims");
  assert.equal(k.tasks.length, 1);
  const t = k.tasks[0]!;
  assert.equal(t.id, "T-01");
  assert.equal(t.column, "claim");
  assert.equal(t.line, 4);
  assert.equal(t.from, undefined);
  assert.equal(t.base, undefined);
  assert.equal(t.updated, undefined);
  assert.deepEqual(t.review, { cycle: 1, of: 3 });
});

test("a task in each column, two fields on one line", () => {
  const md = `# Kanban - LIMS
## To claim
### T-01 Draft the form
- From: muse  To: any
## In progress
### T-02 Build it
- Authority: assigned by board   Base: abc123
- Owner: claude-code
- Scope: src/
- Review: gemini, cycle 2/3
- Updated: 2026-12-18
## done
### AB-10 Ship
- Result: merged
- Unknown: x
`;
  const k = parseKanban(md, P);
  assert.equal(k.mission, "LIMS");
  assert.deepEqual(k.tasks.map((t) => [t.id, t.column]), [["T-01", "claim"], ["T-02", "progress"], ["AB-10", "done"]]);
  assert.equal(k.tasks[0]!.from, "muse");
  assert.equal(k.tasks[0]!.to, "any");
  const t2 = k.tasks[1]!;
  assert.equal(t2.authority, "assigned by board");
  assert.equal(t2.base, "abc123");
  assert.equal(t2.owner, "claude-code");
  assert.deepEqual(t2.review, { agent: "gemini", cycle: 2, of: 3 });
  assert.equal(t2.updated, "2026-12-18");
  assert.equal(k.tasks[2]!.result, "merged");
  assert.deepEqual(k.notes, []);
});

test("bad date, no ID and unknown section give notes", () => {
  const md = `## In progress
### T-01 A
- Updated: 18/12/2026
### Just a title
- Owner: nobody
## Ideas
### T-09 Hidden
`;
  const k = parseKanban(md, "kanban.md");
  assert.equal(k.mission, undefined);
  assert.equal(k.tasks.length, 1);
  assert.equal(k.tasks[0]!.updated, undefined);
  assert.equal(k.notes.length, 3);
});

test("caps: a file over 256 KB is ignored", () => {
  const k = parseKanban("## Done\n### T-01 x\n" + "a".repeat(300 * 1024), P);
  assert.equal(k.tasks.length, 0);
  assert.equal(k.mission, "lims");
  assert.equal(k.notes.length, 1);
});
