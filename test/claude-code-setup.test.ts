import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  OBSERVED_EVENTS,
  defaultSensorPaths,
  isOurs,
  PLUGIN_REPLY_RULE,
  REPLY_RULE,
  planInstall,
  planRemove,
  readSettings,
  writeSettings,
} from "../src/adapters/claude-code/setup.ts";

const paths = { observe: "D:/z/src/sensors/observe.mjs", statusline: "D:/z/src/sensors/statusline.mjs" };
const dirs: string[] = [];
function temp(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-setup-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const userHook = { matcher: "Bash", hooks: [{ type: "command", command: "echo mine" }] };
const userCase = {
  model: "opus",
  hooks: { PreToolUse: [userHook] },
  statusLine: { type: "command", command: "my-line.sh", padding: 2 },
};

describe("isOurs", () => {
  test("matches only our exact command form", () => {
    assert.ok(isOurs('node "D:/z/src/sensors/observe.mjs"'));
    assert.ok(isOurs(' node "C:\\z\\src\\sensors\\statusline.mjs" '));
    assert.ok(isOurs('node "C:/Users/a/AppData/Roaming/npm/node_modules/zenarch/dist/sensors/observe.mjs"'), "installed package");
    for (const foreign of [
      'echo "/x/src/sensors/observe.mjs"',
      'node "/x/src/sensors/observe.mjs" && rm -rf x',
      '"node" "/x/src/sensors/observe.mjs"',
      'node "/x/src/sensors/other.mjs"',
      "my-line.sh",
      42,
      undefined,
    ]) {
      assert.equal(isOurs(foreign), false, String(foreign));
    }
  });
});

describe("planInstall", () => {
  test("installs into {}: every event, our status line, no env", () => {
    const { next, changes } = planInstall({}, paths);
    const hooks = next["hooks"] as Record<string, unknown[]>;
    assert.deepEqual(Object.keys(hooks).sort(), [...OBSERVED_EVENTS].sort());
    for (const event of OBSERVED_EVENTS) assert.ok(JSON.stringify(hooks[event]).includes("observe.mjs"));
    assert.deepEqual((hooks["PreToolUse"] as { matcher?: string }[])[0]?.matcher, "*");
    assert.equal((hooks["Stop"] as { matcher?: string }[])[0]?.matcher, undefined);
    assert.ok(isOurs((next["statusLine"] as { command: string }).command));
    assert.equal(next["env"], undefined);
    assert.equal(changes.length, OBSERVED_EVENTS.length + 2, "hooks, status line, reply allow rule");
  });

  test("keeps other keys and hooks, moves the user's status line command", () => {
    const input = structuredClone(userCase);
    const { next, changes } = planInstall(input, paths);
    assert.deepEqual(input, userCase, "input is not mutated");
    assert.equal(next["model"], "opus");
    const pre = (next["hooks"] as Record<string, unknown[]>)["PreToolUse"];
    assert.equal(pre?.length, 2);
    assert.deepEqual(pre?.[0], userHook);
    const line = next["statusLine"] as { command: string; padding: number };
    assert.equal(line.padding, 2);
    assert.ok(isOurs(line.command));
    assert.deepEqual(next["env"], { ZENARCH_STATUSLINE_CMD: "my-line.sh" });
    assert.ok(changes.includes("move your status line command to env.ZENARCH_STATUSLINE_CMD"));
  });

  test("is idempotent", () => {
    const first = planInstall(userCase, paths);
    const second = planInstall(first.next, paths);
    assert.deepEqual(second.changes, []);
    assert.deepEqual(second.next, first.next);
  });

  test("refuses an existing saved command when the status line is not ours, whatever its value", () => {
    for (const value of ["other.sh", "my-line.sh"]) {
      const input = { ...userCase, env: { ZENARCH_STATUSLINE_CMD: value } };
      assert.throws(() => planInstall(input, paths), /already exists/);
    }
  });

  test("leaves env alone when the status line is already ours", () => {
    const installed = planInstall(userCase, paths).next;
    assert.deepEqual(planInstall(installed, paths).next["env"], { ZENARCH_STATUSLINE_CMD: "my-line.sh" });
  });

  test("uses bare node and a quoted forward-slash path", () => {
    const line = planInstall({}, paths).next["statusLine"] as { command: string };
    assert.equal(line.command, 'node "D:/z/src/sensors/statusline.mjs"');
  });

  test("a moved checkout updates our hook paths; an unchanged one reports nothing", () => {
    const first = planInstall(userCase, paths).next;
    const moved = { observe: "E:/new/src/sensors/observe.mjs", statusline: "E:/new/src/sensors/statusline.mjs" };
    const { next, changes } = planInstall(first, moved);
    assert.ok(changes.includes("update Stop observer hook path"));
    assert.ok(changes.includes("update the ZenArch status line wrapper path"));
    assert.ok(JSON.stringify(next).includes('node \\"E:/new/src/sensors/observe.mjs\\"'));
    assert.ok(!JSON.stringify(next).includes("D:/z/"));
    assert.deepEqual((next["hooks"] as Record<string, unknown[]>)["PreToolUse"]?.[0], userHook);
    assert.deepEqual(planInstall(next, moved).changes, []);
  });
});

describe("planRemove", () => {
  test("gives back the original after install", () => {
    for (const original of [{}, userCase]) {
      const installed = planInstall(original, paths).next;
      assert.deepEqual(planRemove(installed).next, original);
    }
  });

  test("leaves foreign settings alone", () => {
    const { next, changes } = planRemove(userCase);
    assert.deepEqual(next, userCase);
    assert.deepEqual(changes, []);
  });
});

describe("files", () => {
  test("readSettings: missing is {}, invalid JSON and non-objects throw", () => {
    const dir = temp();
    assert.deepEqual(readSettings(path.join(dir, "none.json")), {});
    const bad = path.join(dir, "bad.json");
    writeFileSync(bad, "{ nope");
    assert.throws(() => readSettings(bad), /cannot parse/);
    writeFileSync(bad, "[]");
    assert.throws(() => readSettings(bad), /not a JSON object/);
  });

  test("writeSettings backs up the old content and writes valid JSON", () => {
    const dir = temp();
    const file = path.join(dir, "settings.json");
    assert.equal(writeSettings(file, { a: 1 }), "");
    const backup = writeSettings(file, { a: 2 }, new Date("2026-12-13T10:20:30Z"));
    assert.match(path.basename(backup), /\.zenarch-backup-20261213-102030-000-[0-9a-f]{6}$/);
    assert.deepEqual(JSON.parse(readFileSync(backup, "utf8")), { a: 1 });
    assert.equal(readFileSync(file, "utf8"), '{\n  "a": 2\n}\n');
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
  });

  test("two writes in the same second keep two different backups", () => {
    const dir = temp();
    const file = path.join(dir, "settings.json");
    const now = new Date("2026-12-13T10:20:30.123Z");
    writeSettings(file, { a: 1 }, now);
    const one = writeSettings(file, { a: 2 }, now);
    const two = writeSettings(file, { a: 3 }, now);
    assert.notEqual(one, two);
    assert.deepEqual(JSON.parse(readFileSync(one, "utf8")), { a: 1 });
    assert.deepEqual(JSON.parse(readFileSync(two, "utf8")), { a: 2 });
  });

  test("defaultSensorPaths point at this checkout with forward slashes", () => {
    const p = defaultSensorPaths();
    assert.ok(p.observe.endsWith("/src/sensors/observe.mjs"));
    assert.ok(!p.statusline.includes("\\"));
  });
});

describe("zenarch setup", () => {
  const script = fileURLToPath(new URL("../src/cli/zenarch.ts", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [script, "setup", ...args], { encoding: "utf8" });

  test("dry run leaves the file untouched, --yes changes it with a backup", () => {
    const dir = temp();
    const file = path.join(dir, "settings.json");
    writeFileSync(file, '{"model":"opus"}');
    const dry = run("--settings", file);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /add PreToolUse observer hook/);
    assert.match(dry.stdout, /Nothing written\. Run again with --yes/);
    assert.equal(readFileSync(file, "utf8"), '{"model":"opus"}');

    const written = run("--yes", "--settings", file);
    assert.equal(written.status, 0, written.stderr);
    assert.ok(JSON.parse(readFileSync(file, "utf8")).hooks.Stop);
    assert.equal(readdirSync(dir).filter((f) => f.includes(".zenarch-backup-")).length, 1);

    const removed = run("--remove", "--yes", "--settings", file);
    assert.equal(removed.status, 0, removed.stderr);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { model: "opus" });
  });

  test("unknown flag exits 2, bad JSON exits 1", () => {
    assert.equal(run("--nope").status, 2);
    const file = path.join(temp(), "s.json");
    writeFileSync(file, "{ nope");
    const bad = run("--yes", "--settings", file);
    assert.equal(bad.status, 1);
    assert.equal(readFileSync(file, "utf8"), "{ nope");
  });
});

describe("chat reply allow rule", () => {
  test("install adds only the reply rule, once, and keeps the user's rules", () => {
    const paths = { observe: "D:/z/src/sensors/observe.mjs", statusline: "D:/z/src/sensors/statusline.mjs" };
    const { next, changes } = planInstall({ permissions: { allow: ["Bash(git status)"], deny: ["Read(.env)"] } }, paths);
    assert.deepEqual((next["permissions"] as { allow: string[] }).allow, ["Bash(git status)", REPLY_RULE, PLUGIN_REPLY_RULE]);
    assert.ok(changes.some((c) => c.includes(REPLY_RULE)));
    assert.ok(!JSON.stringify(next).includes("mcp__zenarch__*"));
    const again = planInstall(next, paths);
    assert.equal(JSON.stringify(again.next["permissions"]), JSON.stringify(next["permissions"]));
    assert.ok(!again.changes.some((c) => c.includes(REPLY_RULE)));
  });
  test("remove takes only the reply rule out and drops empty containers", () => {
    assert.deepEqual(planRemove({ permissions: { allow: [REPLY_RULE, "Bash(ls)"] } }).next, { permissions: { allow: ["Bash(ls)"] } });
    assert.deepEqual(planRemove({ permissions: { allow: [REPLY_RULE] } }).next, {});
    assert.deepEqual(planRemove({ permissions: { allow: [PLUGIN_REPLY_RULE, REPLY_RULE, "Bash(ls)"] } }).next, { permissions: { allow: ["Bash(ls)"] } });
  });
  test("install adds the plugin rule when only the hand-registered one is there", () => {
    const paths = { observe: "D:/z/src/sensors/observe.mjs", statusline: "D:/z/src/sensors/statusline.mjs" };
    const { next } = planInstall({ permissions: { allow: [REPLY_RULE] } }, paths);
    assert.deepEqual((next["permissions"] as { allow: string[] }).allow, [REPLY_RULE, PLUGIN_REPLY_RULE]);
  });
  test("a malformed permissions value is refused, not overwritten", () => {
    assert.throws(() => planInstall({ permissions: { allow: "x" } }, { observe: "a/src/sensors/observe.mjs", statusline: "a/src/sensors/statusline.mjs" }));
  });
});
