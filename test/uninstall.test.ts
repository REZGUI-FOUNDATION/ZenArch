// zenarch uninstall (P1-065): plan first, then autostart off, icon off, hooks removed with a backup.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { defaultSensorPaths, planInstall } from "../src/adapters/claude-code/setup.ts";
import { readAccepted, recordAccepted } from "../src/adapters/claude-code/sensors-accepted.ts";
import { writeDoc } from "../src/core/control.ts";
import { runUninstall, type UninstallDeps } from "../src/cli/uninstall.ts";

function setup(withHooks: boolean): { deps: UninstallDeps; dir: string; icon: { removed: number }; out: string[]; err: string[]; io: { out(s: string): void; err(s: string): void } } {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-uninstall-"));
  const autostart = path.join(dir, "ZenArch.cmd");
  writeFileSync(autostart, "@echo off\r\n");
  const settings = path.join(dir, "settings.json");
  const own = { model: "opus", hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] } };
  writeFileSync(settings, JSON.stringify(withHooks ? planInstall(own, defaultSensorPaths()).next : own));
  const icon = { removed: 0 };
  const out: string[] = [];
  const err: string[] = [];
  const deps = { autostart, settings, home: path.join(dir, "home"), removeIcon: () => void icon.removed++ };
  return { deps, dir, icon, out, err, io: { out: (s) => void out.push(s), err: (s) => void err.push(s) } };
}

test("without --yes: shows the plan and changes nothing", () => {
  const s = setup(true);
  const before = readFileSync(s.deps.settings, "utf8");
  assert.equal(runUninstall([], s.io, s.deps), 0);
  assert.match(s.out[0]!, /turn autostart off/);
  assert.match(s.out[0]!, /remove \d+ observer hooks/);
  assert.match(s.out[0]!, /Your data folder stays/);
  assert.ok(existsSync(s.deps.autostart));
  assert.equal(s.icon.removed, 0);
  assert.equal(readFileSync(s.deps.settings, "utf8"), before);
});

test("--yes: autostart file deleted, icon removed, our hooks gone, the user's kept, backup written", () => {
  const s = setup(true);
  assert.equal(runUninstall(["--yes"], s.io, s.deps), 0);
  assert.equal(existsSync(s.deps.autostart), false);
  assert.equal(s.icon.removed, 1);
  const after = JSON.parse(readFileSync(s.deps.settings, "utf8")) as { model: string; hooks: Record<string, unknown>; statusLine?: unknown };
  assert.equal(after.model, "opus");
  assert.deepEqual(Object.keys(after.hooks), ["Stop"]);
  assert.equal(after.statusLine, undefined);
  assert.equal(readdirSync(s.dir).filter((f) => f.startsWith("settings.json.zenarch-backup-")).length, 1);
  assert.ok(existsSync(path.join(s.dir, "home")) === false, "the data folder is never touched");
});

test("nothing to remove: no settings write, no backup; a failing step gives exit 1", () => {
  const s = setup(false);
  rmSync(s.deps.autostart);
  s.deps.removeIcon = () => {
    throw new Error("no PowerShell");
  };
  assert.equal(runUninstall(["-y"], s.io, s.deps), 1);
  assert.match(s.out[0]!, /autostart: already off/);
  assert.match(s.out[0]!, /no ZenArch hooks found/);
  assert.match(s.err[0]!, /failed: icon removed: no PowerShell/);
  assert.equal(readdirSync(s.dir).filter((f) => f.includes("zenarch-backup")).length, 0);
});

test("bad arguments: usage, exit 2", () => {
  const s = setup(false);
  assert.equal(runUninstall(["--force"], s.io, s.deps), 2);
});

test("an earlier yes to the sensors becomes a removal; nothing else in the data folder changes (P6-098)", () => {
  const s = setup(true);
  writeDoc(s.deps.home, "limits", { v: 1 });
  recordAccepted(s.deps.home, defaultSensorPaths());
  const limits = readFileSync(path.join(s.deps.home, "control", "limits.json"), "utf8");
  assert.equal(runUninstall([], s.io, s.deps), 0);
  assert.equal(readAccepted(s.deps.home, defaultSensorPaths()), "yes", "showing the plan changes nothing");
  assert.equal(runUninstall(["--yes"], s.io, s.deps), 0);
  assert.equal(readAccepted(s.deps.home, defaultSensorPaths()), "no");
  assert.equal(readFileSync(path.join(s.deps.home, "control", "limits.json"), "utf8"), limits);
  assert.deepEqual(readdirSync(path.join(s.deps.home, "control")).filter((n) => n.endsWith(".json")).sort(), ["limits.json", "sensors-accepted.json"]);
});

test("--yes names the chat plugin's own removal commands, only when zenarch channel was used", () => {
  const without = setup(true);
  runUninstall(["--yes"], without.io, without.deps);
  assert.doesNotMatch(without.out.join("\n"), /plugin uninstall/);
  const used = setup(true);
  mkdirSync(path.join(used.deps.home, "claude-marketplace"), { recursive: true });
  assert.equal(runUninstall(["--yes"], used.io, used.deps), 0);
  assert.match(used.out.join("\n"), /claude plugin uninstall zenarch@zenarch-local/);
  assert.match(used.out.join("\n"), /and its skill/);
  assert.match(used.out.join("\n"), /marketplace remove zenarch-local/);
});
