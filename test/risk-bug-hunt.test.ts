import assert from "node:assert/strict";
import { test } from "node:test";

import { classify, isInside } from "../src/sensors/risk.mjs";
import { classifyShell } from "../src/sensors/shell-risk.mjs";
import { splitShell } from "../src/sensors/shell.mjs";

test("a `>& file` redirect is recorded, so a write to a security file is L3 (#782)", () => {
  assert.deepEqual(splitShell("echo hi >& out.log").commands, [{ words: ["echo", "hi"], redirects: ["out.log"] }]);
  assert.deepEqual(splitShell("echo hi >&2").commands[0]?.redirects, [], "a descriptor copy is still not a file");
  assert.equal(classifyShell("echo hi >& /home/u/.claude/settings.json", { cwd: "/home/u/p", home: "/home/u", tool: "Bash" }).level, "L3");
});

test("a path under a drive root is inside it (#788)", () => {
  assert.equal(isInside("c:/x", "c:/"), true);
  assert.equal(isInside("C:/Users/a/f.txt", "c:/"), true);
  assert.equal(isInside("/etc/x", "/"), true);
  assert.equal(isInside("c:/x", "c:/x"), true);
  assert.equal(isInside("c:/xy", "c:/x"), false);
  assert.equal(isInside("d:/x", "c:/"), false);
  assert.equal(classify({ tool: "Write", input: { file_path: "C:/proj/a.ts" }, cwd: "C:/", home: "C:/Users/u" }).level, "L1");
});
