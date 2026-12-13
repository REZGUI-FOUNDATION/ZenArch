import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { createClaudeCodePlugin, MANIFEST } from "../src/adapters/claude-code/plugin.ts";
import { EventBus } from "../src/core/events.ts";
import { Journal } from "../src/core/journal.ts";
import { parseManifest } from "../src/core/manifest.ts";
import { Registry } from "../src/core/registry.ts";

const root = mkdtempSync(path.join(tmpdir(), "zenarch-ccplugin-"));
after(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
let home = "";
let projects = "";
let file = "";
let registry: Registry;
const SECRET = "ZZ-top-secret-transcript-text-ZZ";
const line = (type: string) => JSON.stringify({ type, timestamp: "2026-12-13T10:00:00Z", message: SECRET }) + "\n";

beforeEach(() => {
  n += 1;
  home = path.join(root, `home${n}`);
  projects = path.join(root, `projects${n}`);
  mkdirSync(path.join(projects, "proj"), { recursive: true });
  file = path.join(projects, "proj", "s1.jsonl");
  registry = new Registry(new EventBus());
  registry.register(createClaudeCodePlugin({ home, projectsDir: projects, forcePoll: true, pollMs: 50 }));
});

const entries = () =>
  new Journal(home)
    .readAll()
    .records.filter((r) => r.type === "claude-code.entry")
    .map((r) => r.data as { offset: number; session: string; kind?: string });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms = 3_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(25);
  }
  return check();
}

/** Every file under the home, as text. */
function everythingInHome(dir: string): string {
  let text = "";
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, item.name);
    text += item.isDirectory() ? everythingInHome(p) : readFileSync(p, "utf8");
  }
  return text;
}

describe("claude-code adapter plugin", () => {
  test("the manifest passes the contract", () => {
    const manifest = parseManifest(MANIFEST);
    assert.equal(manifest.name, "claude-code");
    assert.equal(manifest.kind, "adapter-harness");
    assert.equal(manifest.sensitivity, "S2");
  });

  test("exit test: enabling with existing history writes no entry records", async () => {
    writeFileSync(file, line("user") + line("assistant"));
    await registry.enable("claude-code");
    await sleep(200);
    assert.equal(entries().length, 0);
    await registry.disable("claude-code");
    assert.equal(entries().length, 0);
  });

  test("a new line becomes one pointer record, and no transcript text reaches the journal", async () => {
    writeFileSync(file, line("user"));
    await registry.enable("claude-code");
    appendFileSync(file, line("assistant"));
    assert.ok(await until(() => entries().length >= 1), "no record arrived");
    await sleep(200);
    await registry.disable("claude-code");
    const found = entries();
    assert.equal(found.length, 1);
    assert.equal(found[0]?.session, "s1");
    assert.equal(found[0]?.kind, "assistant");
    const record = new Journal(home).readAll().records.find((r) => r.type === "claude-code.entry");
    assert.equal(record?.source, "claude-code");
    assert.deepEqual(Object.keys(record?.data as object).sort(), ["at", "bytes", "file", "kind", "offset", "project", "session"]);
    assert.ok(!everythingInHome(home).includes(SECRET));
  });

  test("disabling stops the watcher", async () => {
    writeFileSync(file, line("user"));
    await registry.enable("claude-code");
    await registry.disable("claude-code");
    appendFileSync(file, line("assistant"));
    await sleep(400);
    assert.equal(entries().length, 0);
  });

  test("enabling again does not replay lines already recorded; a line written while disabled comes once", async () => {
    writeFileSync(file, line("user"));
    await registry.enable("claude-code");
    appendFileSync(file, line("assistant"));
    assert.ok(await until(() => entries().length === 1));
    await registry.disable("claude-code");
    appendFileSync(file, line("user"));
    await registry.enable("claude-code");
    assert.ok(await until(() => entries().length === 2));
    await sleep(300);
    await registry.disable("claude-code");
    const offsets = entries().map((e) => e.offset);
    assert.equal(offsets.length, 2);
    assert.equal(new Set(offsets).size, 2);
  });

  test("options given to enable() override pollMs and forcePoll only when typed right", async () => {
    writeFileSync(file, line("user"));
    await registry.enable("claude-code", { pollMs: "fast", forcePoll: 1 });
    appendFileSync(file, line("assistant"));
    assert.ok(await until(() => entries().length === 1));
    await registry.disable("claude-code");
  });
});
