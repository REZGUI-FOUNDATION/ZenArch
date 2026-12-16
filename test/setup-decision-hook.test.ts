// P2-011: `zenarch setup` installs the decision hook, and the remove, the undo record and the checks know it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { sensorEntries } from "../src/adapters/claude-code/sensor-entries.ts";
import { readAccepted, recordAccepted } from "../src/adapters/claude-code/sensors-accepted.ts";
import { DECIDE_TIMEOUT_S, defaultSensorPaths, planInstall, planRemove } from "../src/adapters/claude-code/setup.ts";
import { LONGEST_WAIT_MS } from "../src/core/decisions-clean.ts";
import { waitMs } from "../src/sensors/decide.mjs";
import { groupChanges } from "../ui/src/lib/connect-claude.ts";

const paths = defaultSensorPaths();
const { decide: _decide, ...before } = paths; // what a version before this one installed
type Group = { matcher?: string; hooks: { command: string; async?: boolean; timeout: number }[] };
const groups = (s: Record<string, unknown>): Group[] => (s["hooks"] as Record<string, Group[]>)["PermissionRequest"] ?? [];

test("setup adds one synchronous decision hook on every permission request, next to the observer", () => {
  const { next, changes } = planInstall({}, paths);
  assert.ok(changes.includes("add PermissionRequest decision hook"));
  const hook = groups(next).find((g) => g.hooks[0]!.command.endsWith('/decide.mjs"'))!;
  assert.deepEqual(hook, { matcher: "*", hooks: [{ type: "command", command: `node "${paths.decide}"`, timeout: DECIDE_TIMEOUT_S }] });
  assert.equal(groups(next).length, 2);
  assert.deepEqual(planInstall(next, paths).changes, [], "a second setup changes nothing");
  assert.ok(groupChanges(changes).some((g) => g.key === "decide" && g.n === 1), "the Connect card has words for it");
});

test("the hook always ends by itself: its longest wait is under its timeout and the cleaner's limit", () => {
  assert.equal(waitMs({}), LONGEST_WAIT_MS);
  assert.ok(LONGEST_WAIT_MS + 5_000 < DECIDE_TIMEOUT_S * 1000);
});

test("the remove takes it out, names it, and keeps the user's own hook on the same event", () => {
  const mine = { matcher: "Bash", hooks: [{ type: "command", command: "my-hook.sh" }] };
  const installed = planInstall({ hooks: { PermissionRequest: [mine] } }, paths).next;
  const { next, changes } = planRemove(installed);
  assert.ok(changes.includes("remove PermissionRequest decision hook") && changes.includes("remove PermissionRequest observer hook"));
  assert.deepEqual(next["hooks"], { PermissionRequest: [mine] });
});

test("an install from before keeps its entries, reads as one entry short, and its yes does not cover the new one", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-decide-setup-"));
  try {
    const file = path.join(home, "settings.json");
    const old = planInstall({}, before).next;
    writeFileSync(file, JSON.stringify(old));
    const e = sensorEntries(file, paths);
    assert.deepEqual([e.state, e.missing], ["partial", 1]);
    assert.deepEqual(planInstall(old, paths).changes, ["add PermissionRequest decision hook"]);
    recordAccepted(home, before);
    assert.equal(readAccepted(home, paths), "changed", "a repair must ask, never add it alone");
    recordAccepted(home, paths);
    assert.equal(readAccepted(home, paths), "yes");
    writeFileSync(file, JSON.stringify(planInstall(old, paths).next));
    assert.equal(sensorEntries(file, paths).state, "installed");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
