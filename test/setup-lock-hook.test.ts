// P3-048: `zenarch setup` installs the lock hook and keeps it apart from the observer (board answer Q7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK_MATCHER, defaultSensorPaths, planInstall, planRemove } from "../src/adapters/claude-code/setup.ts";

const paths = { observe: "D:/z/src/sensors/observe.mjs", statusline: "D:/z/src/sensors/statusline.mjs", lock: "D:/z/src/sensors/lock.mjs" };
type Group = { matcher?: string; hooks: { command: string; async?: boolean; timeout?: number }[] };
const groups = (settings: Record<string, unknown>, event: string): Group[] => ((settings["hooks"] as Record<string, Group[]>)[event] ?? []);

test("setup adds a synchronous lock hook on file edits and on session end, next to the observer", () => {
  const { next, changes } = planInstall({}, paths);
  assert.ok(changes.includes("add PreToolUse lock hook") && changes.includes("add SessionEnd lock hook"));
  const pre = groups(next, "PreToolUse");
  assert.deepEqual(pre.map((g) => [g.matcher, g.hooks.map((h) => h.command)]), [
    ["*", ['node "D:/z/src/sensors/observe.mjs"']],
    [LOCK_MATCHER, ['node "D:/z/src/sensors/lock.mjs"']],
  ]);
  assert.equal(pre[1]!.hooks[0]!.async, undefined, "the lock answer must decide the edit, so it is not async");
  assert.deepEqual(groups(next, "SessionEnd").flatMap((g) => g.hooks.map((h) => h.command)), ['node "D:/z/src/sensors/observe.mjs"', 'node "D:/z/src/sensors/lock.mjs"']);
  assert.deepEqual(planInstall(next, paths).changes, [], "a second setup changes nothing");
});

test("a moved checkout updates each hook to its own script, never swapping observer and lock", () => {
  const first = planInstall({}, paths).next;
  const moved = { observe: "E:/n/src/sensors/observe.mjs", statusline: "E:/n/src/sensors/statusline.mjs", lock: "E:/n/src/sensors/lock.mjs" };
  const { next, changes } = planInstall(first, moved);
  assert.ok(changes.includes("update PreToolUse lock hook path"));
  assert.deepEqual(groups(next, "PreToolUse").map((g) => g.hooks[0]!.command), ['node "E:/n/src/sensors/observe.mjs"', 'node "E:/n/src/sensors/lock.mjs"']);
});

test("uninstall removes the lock hook too, and keeps the user's own hooks", () => {
  const mine = { matcher: "Bash", hooks: [{ type: "command", command: "echo mine" }] };
  const installed = planInstall({ hooks: { PreToolUse: [mine] } }, paths).next;
  const { next, changes } = planRemove(installed);
  assert.ok(changes.includes("remove PreToolUse lock hook"));
  assert.deepEqual(next["hooks"], { PreToolUse: [mine] });
});

test("the default paths include the lock hook of this checkout", () => {
  assert.ok(defaultSensorPaths().lock?.endsWith("/src/sensors/lock.mjs"));
});
