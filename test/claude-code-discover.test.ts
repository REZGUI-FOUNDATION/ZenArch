import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import {
  claudeConfigDir,
  claudeProjectsDir,
  defaultEnv,
  discoverTools,
  findOnPath,
  inspectClaudeCode,
  type Env,
} from "../src/adapters/claude-code/discover.ts";

const win = process.platform === "win32";
const dirs: string[] = [];
function temp(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-discover-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// A fake executable named "claude" (claude.cmd on Windows) in a folder.
function fakeTool(dir: string, name = "claude", mode = 0o755): string {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, win ? `${name}.cmd` : name);
  writeFileSync(file, "");
  if (!win) chmodSync(file, mode);
  return file;
}

function envFor(home: string, pathDirs: string[], extra: Record<string, string> = {}): Env {
  const key = win ? "Path" : "PATH";
  return { env: { [key]: pathDirs.join(path.delimiter), ...extra }, home, platform: process.platform };
}

describe("discoverTools", () => {
  test("finds a tool on PATH", () => {
    const home = temp();
    const bin = path.join(home, "bin");
    const file = fakeTool(bin);
    const claude = discoverTools(envFor(home, [bin])).find((t) => t.name === "Claude Code");
    assert.deepEqual(claude, { name: "Claude Code", found: true, path: file });
  });

  test("finds Claude Code only in <home>/.local/bin", () => {
    const home = temp();
    const file = fakeTool(path.join(home, ".local", "bin"));
    const claude = discoverTools(envFor(home, [])).find((t) => t.name === "Claude Code");
    assert.equal(claude?.path, file);
  });

  test("reports a missing tool, and skips empty PATH entries", () => {
    const home = temp();
    const tools = discoverTools(envFor(home, ["", path.join(home, "none")]));
    assert.ok(tools.every((t) => !t.found && t.path === undefined));
    assert.equal(findOnPath("claude", envFor(home, [""])), undefined);
  });

  test("PATHEXT decides which extension counts", { skip: !win }, () => {
    const home = temp();
    const bin = path.join(home, "bin");
    fakeTool(bin);
    assert.ok(findOnPath("claude", envFor(home, [bin], { PATHEXT: ".CMD" })));
    assert.equal(findOnPath("claude", envFor(home, [bin], { PATHEXT: ".EXE" })), undefined);
  });

  test("a file without the execute bit is not found", { skip: win }, () => {
    const home = temp();
    const bin = path.join(home, "bin");
    fakeTool(bin, "claude", 0o644);
    assert.equal(findOnPath("claude", envFor(home, [bin])), undefined);
  });
});

describe("inspectClaudeCode", () => {
  test("CLAUDE_CONFIG_DIR overrides when absolute, is ignored when relative", () => {
    const home = temp();
    const custom = path.join(temp(), "cfg");
    assert.equal(claudeConfigDir(envFor(home, [], { CLAUDE_CONFIG_DIR: custom })), custom);
    assert.equal(claudeProjectsDir(envFor(home, [], { CLAUDE_CONFIG_DIR: custom })), path.join(custom, "projects"));
    assert.equal(claudeConfigDir(envFor(home, [], { CLAUDE_CONFIG_DIR: "relative/dir" })), path.join(home, ".claude"));
    assert.equal(claudeConfigDir(envFor(home, [])), path.join(home, ".claude"));
  });

  test("settings with hooks and statusLine keys", () => {
    const home = temp();
    const cfg = path.join(home, ".claude");
    mkdirSync(path.join(cfg, "projects"), { recursive: true });
    writeFileSync(path.join(cfg, "settings.json"), JSON.stringify({ hooks: {}, statusLine: { type: "command" } }));
    const info = inspectClaudeCode(envFor(home, []));
    assert.equal(info.configDirExists, true);
    assert.equal(info.projectsDirExists, true);
    assert.equal(info.settingsExists, true);
    assert.deepEqual(info.settingsKeys, { hooks: true, statusLine: true });
  });

  test("settings with neither key", () => {
    const home = temp();
    mkdirSync(path.join(home, ".claude"), { recursive: true });
    writeFileSync(path.join(home, ".claude", "settings.json"), "{}");
    const info = inspectClaudeCode(envFor(home, []));
    assert.deepEqual(info.settingsKeys, { hooks: false, statusLine: false });
    assert.equal(info.projectsDirExists, false);
  });

  test("invalid JSON gives undefined keys; missing file gives settingsExists false", () => {
    const home = temp();
    mkdirSync(path.join(home, ".claude"), { recursive: true });
    const bad = path.join(home, ".claude", "settings.json");
    writeFileSync(bad, "{oops");
    const broken = inspectClaudeCode(envFor(home, []));
    assert.equal(broken.settingsExists, true);
    assert.equal(broken.settingsKeys, undefined);
    writeFileSync(bad, "[1]");
    assert.equal(inspectClaudeCode(envFor(home, [])).settingsKeys, undefined);
    const missing = inspectClaudeCode(envFor(temp(), []));
    assert.equal(missing.settingsExists, false);
    assert.equal(missing.configDirExists, false);
    assert.equal(missing.settingsKeys, undefined);
  });

  test("defaultEnv reads the real process", () => {
    const e = defaultEnv();
    assert.equal(e.platform, process.platform);
    assert.equal(typeof e.home, "string");
  });
});
