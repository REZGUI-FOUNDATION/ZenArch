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
  planInstall,
  planRemove,
  readSettings,
  writeSettings,
} from "../src/adapters/claude-code/setup.ts";

const paths = { node: "C:/node/node.exe", observe: "D:/z/src/sensors/observe.mjs", statusline: "D:/z/src/sensors/statusline.mjs" };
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
    assert.equal(changes.length, OBSERVED_EVENTS.length + 1);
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

  test("refuses a conflicting saved command", () => {
    const input = { ...userCase, env: { ZENARCH_STATUSLINE_CMD: "other.sh" } };
    assert.throws(() => planInstall(input, paths), /different command/);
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
    assert.ok(backup.endsWith(".zenarch-backup-20261213-102030"));
    assert.deepEqual(JSON.parse(readFileSync(backup, "utf8")), { a: 1 });
    assert.equal(readFileSync(file, "utf8"), '{\n  "a": 2\n}\n');
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
  });

  test("defaultSensorPaths point at this checkout with forward slashes", () => {
    const p = defaultSensorPaths();
    assert.ok(p.observe.endsWith("/src/sensors/observe.mjs"));
    assert.ok(!p.node.includes("\\"));
  });
});

describe("script", () => {
  const script = fileURLToPath(new URL("../scripts/claude-setup.ts", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

  test("dry run leaves the file untouched, --write changes it with a backup", () => {
    const dir = temp();
    const file = path.join(dir, "settings.json");
    writeFileSync(file, '{"model":"opus"}');
    const dry = run("--settings", file);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /add PreToolUse observer hook/);
    assert.match(dry.stdout, /Nothing written\. Add --write to apply\./);
    assert.equal(readFileSync(file, "utf8"), '{"model":"opus"}');

    const written = run("--write", "--settings", file);
    assert.equal(written.status, 0, written.stderr);
    assert.ok(JSON.parse(readFileSync(file, "utf8")).hooks.Stop);
    assert.equal(readdirSync(dir).filter((f) => f.includes(".zenarch-backup-")).length, 1);

    const removed = run("--remove", "--write", "--settings", file);
    assert.equal(removed.status, 0, removed.stderr);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { model: "opus" });
  });

  test("unknown flag exits 2, bad JSON exits 1", () => {
    assert.equal(run("--nope").status, 2);
    const file = path.join(temp(), "s.json");
    writeFileSync(file, "{ nope");
    const bad = run("--write", "--settings", file);
    assert.equal(bad.status, 1);
    assert.equal(readFileSync(file, "utf8"), "{ nope");
  });
});
