import assert from "node:assert/strict";
import { test } from "node:test";
import { effectLine, shellQuote, undoLine } from "../src/core/undo.ts";

const a = "a".repeat(40);
const b = "b".repeat(40);

test("file edits give a git restore line, a commit range a git revert line, anything else none", () => {
  assert.equal(undoLine({ files: [{ path: "src/a.ts", exists: true }, { path: "gone.ts", exists: false }], commands: [] }), "git restore -- 'src/a.ts'");
  assert.equal(undoLine({ files: [{ path: "src/a.ts", exists: true }], commands: [], diff: { from: a, to: b } }), `git revert --no-edit ${a}..${b}`);
  assert.equal(undoLine({ files: [], commands: [{ command: "curl -X POST https://example.invalid", ok: true }] }), "none", "a command run has no undo");
});

test("a path cannot break out of its quotes", () => {
  assert.equal(shellQuote("it's $(rm -rf ~).ts"), `'it'\\''s $(rm -rf ~).ts'`);
  assert.equal(undoLine({ files: [{ path: "x';touch y;'.ts", exists: true }], commands: [] }), `git restore -- 'x'\\'';touch y;'\\''.ts'`);
});

test("the effect line", () => {
  assert.equal(effectLine({ files: [], commands: [] }), "no change recorded");
  assert.equal(effectLine({ files: [{ path: "a", exists: true }], commands: [] }), "1 file edited");
  assert.equal(effectLine({ files: [{ path: "a", exists: true }, { path: "b", exists: false }], commands: [], diff: { from: a, to: b } }), "commits aaaaaaaaaaaa..bbbbbbbbbbbb, 2 files edited");
});
