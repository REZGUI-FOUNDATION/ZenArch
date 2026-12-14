// Managed settings for the channel (P1-072, part 2): merge only, never overwrite, one admin prompt.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runChannel, type ChannelDeps } from "../src/cli/channel.ts";
import { elevatedScript, planManaged } from "../src/cli/managed.ts";

const ENTRY = { marketplace: "zenarch-local", plugin: "zenarch" };

test("missing file: channels on and our entry", () => {
  const p = planManaged(undefined);
  assert.ok("next" in p);
  assert.deepEqual(p.next, { channelsEnabled: true, allowedChannelPlugins: [ENTRY] });
});

test("existing file: every other key and entry kept; already allowed gives no change", () => {
  const other = { marketplace: "m", plugin: "p" };
  const p = planManaged(JSON.stringify({ model: "x", allowedChannelPlugins: [other] }));
  assert.ok("next" in p);
  assert.deepEqual(p.next, { model: "x", allowedChannelPlugins: [other, ENTRY], channelsEnabled: true });
  const same = planManaged(JSON.stringify({ channelsEnabled: true, allowedChannelPlugins: [ENTRY] }));
  assert.ok("changes" in same && same.changes.length === 0);
});

test("refused: bad JSON, not an object, channels turned off by an admin, a non-list allow-list", () => {
  for (const text of ["{oops", "[1]", JSON.stringify({ channelsEnabled: false }), JSON.stringify({ allowedChannelPlugins: "all" })]) {
    assert.ok("refused" in planManaged(text), text);
  }
});

test("elevated script: backup first, then copy; quotes escaped per shell", () => {
  const win = elevatedScript("win32", "C:\\h\\it's.json", "C:\\Program Files\\ClaudeCode\\managed-settings.json", "S");
  assert.match(win, /Copy-Item -LiteralPath 'C:\\Program Files\\ClaudeCode\\managed-settings\.json' -Destination 'C:\\Program Files\\ClaudeCode\\managed-settings\.json\.zenarch-backup-S'/);
  assert.ok(win.indexOf("zenarch-backup-S") < win.indexOf("'C:\\h\\it''s.json'"));
  const sh = elevatedScript("linux", "/h/it's.json", "/etc/claude-code/managed-settings.json", "S");
  assert.match(sh, /cp '\/etc\/claude-code\/managed-settings\.json' '\/etc\/claude-code\/managed-settings\.json\.zenarch-backup-S'/);
  assert.match(sh, /cp '\/h\/it'\\''s\.json' '\/etc\/claude-code\/managed-settings\.json'/);
});

function deps(root: string, elevate: (script: string) => boolean): ChannelDeps {
  const userHome = path.join(root, "user");
  const plugins = path.join(userHome, ".claude", "plugins");
  mkdirSync(plugins, { recursive: true });
  writeFileSync(path.join(plugins, "known_marketplaces.json"), JSON.stringify({ "zenarch-local": {} }));
  writeFileSync(path.join(plugins, "installed_plugins.json"), JSON.stringify({ plugins: { "zenarch@zenarch-local": [] } }));
  return { home: path.join(root, "zen"), userHome, node: "n", bin: "b", version: "0.1.0", claude: () => ({ status: 0, output: "" }), now: () => new Date("2026-12-15T10:00:00Z"), managed: path.join(root, "cc", "managed-settings.json"), elevate };
}

test("one admin prompt merges the file; a declined prompt leaves it unchanged and exits 1", () => {
  const root = mkdtempSync(path.join(tmpdir(), "zen-managed-"));
  let prompts = 0;
  // Stand-in for the elevated copy: the merged file is written in the data home, then copied in.
  const d = deps(root, () => {
    prompts++;
    mkdirSync(path.dirname(d.managed), { recursive: true });
    copyFileSync(path.join(d.home, "managed-settings.next.json"), d.managed);
    return true;
  });
  mkdirSync(path.dirname(d.managed), { recursive: true });
  writeFileSync(d.managed, JSON.stringify({ keep: 1 }));
  const out: string[] = [];
  assert.equal(runChannel(["--yes"], { out: (s) => void out.push(s), err: () => undefined }, d), 0);
  assert.equal(prompts, 1);
  assert.deepEqual(JSON.parse(readFileSync(d.managed, "utf8")), { keep: 1, channelsEnabled: true, allowedChannelPlugins: [ENTRY] });

  const root2 = mkdtempSync(path.join(tmpdir(), "zen-managed-"));
  const d2 = deps(root2, () => false);
  const err: string[] = [];
  assert.equal(runChannel(["--yes"], { out: () => undefined, err: (s) => void err.push(s) }, d2), 1);
  assert.match(err.join("\n"), /admin prompt was declined/);
  assert.equal(existsSync(d2.managed), false);
});
