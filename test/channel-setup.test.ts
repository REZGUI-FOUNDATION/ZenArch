// zenarch channel (P1-072, part 1): local marketplace, plugin install, shadow server removal. claude is faked.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { marketplaceFiles, runChannel, type ChannelDeps } from "../src/cli/channel.ts";

function setup(): { d: ChannelDeps; calls: string[][]; out: string[]; err: string[]; io: { out(s: string): void; err(s: string): void } } {
  const root = mkdtempSync(path.join(tmpdir(), "zen-channel-"));
  const calls: string[][] = [];
  const out: string[] = [];
  const err: string[] = [];
  const d: ChannelDeps = {
    home: path.join(root, "zen"),
    userHome: path.join(root, "user"),
    node: "/usr/bin/node",
    bin: "/opt/zenarch/cli/zenarch.js",
    version: "0.1.0",
    claude: (a) => (calls.push(a), { status: 0, output: "" }),
    now: () => new Date("2026-12-15T10:00:00Z"),
    managed: path.join(root, "managed-settings.json"),
    elevate: () => true,
  };
  mkdirSync(d.userHome, { recursive: true });
  return { d, calls, out, err, io: { out: (s) => void out.push(s), err: (s) => void err.push(s) } };
}

function markInstalled(d: ChannelDeps): void {
  const dir = path.join(d.userHome, ".claude", "plugins");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "known_marketplaces.json"), JSON.stringify({ "zenarch-local": {} }));
  writeFileSync(path.join(dir, "installed_plugins.json"), JSON.stringify({ plugins: { "zenarch@zenarch-local": [] } }));
  writeFileSync(d.managed, JSON.stringify({ channelsEnabled: true, allowedChannelPlugins: [{ marketplace: "zenarch-local", plugin: "zenarch" }] }));
}

test("the plugin's server runs zenarch mcp with this node, this CLI and this data home", () => {
  const files = marketplaceFiles("/usr/bin/node", "/z/zenarch.js", "/h", "0.1.0");
  const mcp = JSON.parse(files["plugins/zenarch/.mcp.json"]!) as { mcpServers: { zenarch: { command: string; args: string[] } } };
  assert.deepEqual(mcp.mcpServers.zenarch, { command: "/usr/bin/node", args: ["/z/zenarch.js", "mcp", "--home", "/h"] });
  assert.equal((JSON.parse(files[".claude-plugin/marketplace.json"]!) as { name: string }).name, "zenarch-local");
});

test("the plugin carries the ZenArch skill for interactive sessions (P6-137)", () => {
  const files = marketplaceFiles("/usr/bin/node", "/z/zenarch.js", "/h", "0.1.0");
  const skill = files["plugins/zenarch/skills/zenarch/SKILL.md"]!;
  assert.match(skill, /^---\nname: zenarch\ndescription: .*ZenArch.*\n---\n/);
  for (const tool of ["zenarch_help", "zenarch_needs_you", "zenarch_open_problems", "zenarch_health"]) assert.ok(skill.includes(tool), tool);
  assert.match(skill, /Never change ZenArch settings/);
});

test("without --yes: the plan only, nothing written, claude never run", () => {
  const s = setup();
  assert.equal(runChannel([], s.io, s.d), 0);
  assert.match(s.out[0]!, /claude plugin marketplace add/);
  assert.match(s.out[0]!, /claude plugin install zenarch@zenarch-local/);
  assert.equal(s.calls.length, 0);
  assert.equal(existsSync(s.d.home), false);
});

test("--yes on a fresh profile: files written, marketplace added, plugin installed", () => {
  const s = setup();
  assert.equal(runChannel(["--yes"], s.io, s.d), 0);
  const dir = path.join(s.d.home, "claude-marketplace");
  assert.deepEqual(s.calls, [["plugin", "marketplace", "add", dir], ["plugin", "install", "zenarch@zenarch-local"]]);
  assert.ok(existsSync(path.join(dir, "plugins", "zenarch", ".mcp.json")));
  assert.ok(existsSync(path.join(dir, "plugins", "zenarch", "skills", "zenarch", "SKILL.md")));
});

test("already set up: nothing to do; changed files: uninstall then install again", () => {
  const s = setup();
  markInstalled(s.d);
  assert.equal(runChannel(["--yes"], s.io, s.d), 0);
  assert.deepEqual(s.calls, [["plugin", "uninstall", "zenarch@zenarch-local"], ["plugin", "install", "zenarch@zenarch-local"]]);
  s.calls.length = 0;
  s.out.length = 0;
  assert.equal(runChannel(["--yes"], s.io, s.d), 0);
  assert.deepEqual(s.calls, []);
  assert.equal(s.out[0], "The ZenArch channel plugin is already set up.");
});

test("a hand-registered zenarch server: backup of ~/.claude.json, then claude mcp remove", () => {
  const s = setup();
  markInstalled(s.d);
  runChannel(["--yes"], s.io, s.d);
  s.calls.length = 0;
  writeFileSync(path.join(s.d.userHome, ".claude.json"), JSON.stringify({ mcpServers: { zenarch: { command: "node" } } }));
  assert.equal(runChannel(["--yes"], s.io, s.d), 0);
  assert.deepEqual(s.calls, [["mcp", "remove", "zenarch", "-s", "user"]]);
  const backups = readdirSync(s.d.userHome).filter((f) => f.startsWith(".claude.json.zenarch-backup-"));
  assert.equal(backups.length, 1);
  assert.match(readFileSync(path.join(s.d.userHome, backups[0]!), "utf8"), /zenarch/);
});

test("claude missing or failing: exit 1 with the reason; bad flags: exit 2", () => {
  const s = setup();
  s.d.claude = () => ({ status: null, output: "" });
  assert.equal(runChannel(["--yes"], s.io, s.d), 1);
  assert.match(s.err[0]!, /claude\) was not found/);
  assert.equal(runChannel(["--force"], s.io, s.d), 2);
});

test("--no-admin: the plugin is installed and no administrator prompt is ever asked (installers, 19/12/2026)", () => {
  const s = setup();
  let prompts = 0;
  s.d.elevate = () => (prompts++, true);
  assert.equal(runChannel([], s.io, s.d), 0);
  const planWithAdmin = s.out.join("\n");
  s.out.length = 0;
  assert.equal(runChannel(["--no-admin"], s.io, s.d), 0);
  assert.ok(!s.out.join("\n").includes("admin prompt"), "the plan has no admin step");
  assert.match(planWithAdmin, /admin prompt/, "without the flag the admin step is planned");
  assert.equal(runChannel(["--yes", "--no-admin"], s.io, s.d), 0);
  assert.equal(prompts, 0);
  assert.ok(s.calls.some((c) => c.join(" ") === "plugin install zenarch@zenarch-local"));
  assert.equal(existsSync(s.d.managed), false);
  assert.match(s.out.at(-1)!, /cockpit chat needs nothing more/);
  assert.equal(runChannel(["--yes", "--yes"], s.io, s.d), 2);
  assert.equal(runChannel(["--other"], s.io, s.d), 2);
});
