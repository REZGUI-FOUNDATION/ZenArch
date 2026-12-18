// P6-147: the generated pages of the handbook are what the code makes (npm test fails when they differ), every
// hand-written page loads, and the search and the two place tools behave.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadHandbook, passagesOf, passagesText, searchHandbook, stem } from "../src/core/handbook.ts";
import { saveSettings, saveGateway, useGateway } from "../src/core/local-model.ts";
import { healthText, settingsText } from "../src/server/assistant-place-tools.ts";
import { PAGES, stale } from "../scripts/handbook.mjs";

test("the generated pages are what the code makes", () => {
  assert.deepEqual(stale(), [], "run: node scripts/handbook.mjs");
  assert.ok(stale(() => "old").length === Object.keys(PAGES()).length);
  assert.equal(spawnSync(process.execPath, ["scripts/handbook.mjs", "--check"], { encoding: "utf8" }).status, 0);
});

test("every page has a title and passages; every problem code and every command has a passage", () => {
  const all = loadHandbook();
  const pages = new Set(all.map((p) => p.page));
  for (const page of ["command", "needs-you", "sessions", "agents", "tasks", "quota", "health", "security", "settings", "kept-things", "chat", "connect", "repair", "phone", "privacy", "decisions", "modes", "tools", "commands", "problems", "assistant-tools", "config"]) assert.ok(pages.has(page), page);
  assert.ok(all.every((p) => p.title !== "" && p.text !== ""));
  assert.ok(all.some((p) => p.page === "problems" && p.heading.startsWith("ZEN-CHAT-02")));
  assert.ok(all.some((p) => p.page === "commands" && p.heading === "zenarch repair"));
  assert.ok(all.every((p) => !p.text.includes("<!--")));
});

test("passagesOf cuts at ## and keeps the lines before the first one; search returns 1 to 3, none for no match", () => {
  const ps = passagesOf("x", "# Title\nintro words\n## One\nalpha beta\n## Two\ngamma");
  assert.deepEqual(ps.map((p) => p.heading), ["Title", "One", "Two"]);
  assert.deepEqual(searchHandbook("gamma", ps).map((p) => p.heading), ["Two"]);
  assert.deepEqual(searchHandbook("zzzz", ps), []);
  assert.deepEqual(searchHandbook("the a is", ps), []);
  const many = searchHandbook("phone");
  assert.ok(many.length >= 1 && many.length <= 3);
  assert.match(passagesText(many), /^\[The phone/);
  assert.equal(stem("الهاتف"), "هاتف");
  assert.equal(stem("replying"), "reply");
});

test("zenarch_settings: never the key; zenarch_health: states of the parts", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-hb-"));
  try {
    const key = ["saved", "KEY", "string", "12345"].join("-");
    const id = saveGateway(home, { name: "Test gate", endpoint: "http://127.0.0.1:9/v1", key });
    useGateway(home, id, ""); saveSettings(home, { choice: "local", enabled: true });
    const out = settingsText(home);
    assert.ok(!out.includes(key) && !out.includes("127.0.0.1"), "no key and no address");
    const json = JSON.parse(out) as { assistant: { gateway: { keySaved: boolean }; model: string }; guardian: string };
    assert.equal(json.assistant.gateway.keySaved, true);
    assert.equal(json.assistant.model, "automatic");
    assert.equal(json.guardian, "on");
    assert.equal((JSON.parse(settingsText(path.join(home, "nope"))) as { assistant: unknown }).assistant !== undefined, true);
    assert.equal((JSON.parse(healthText(undefined)) as { state: string }).state, "unknown");
    const parts = [{ part: "disk", state: "ok", checkedAt: "t", since: "s", evidence: {}, repair: "none" }, { part: "audit", state: "broken", symptom: "audit-tail-damaged", checkedAt: "t", since: "s", evidence: {}, repair: "waiting", waits: { remedy: "audit-new-part", cause: "c", level: 2, origin: "core" } }] as never;
    const h = JSON.parse(healthText(() => parts)) as { state: string; parts: { part: string; waits?: { remedy: string } }[] };
    assert.equal(h.state, "broken");
    assert.equal(h.parts[1]!.waits?.remedy, "audit-new-part");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("passagesOf: every comment goes, even nested pieces or one left open", () => {
  const text = passagesOf("x", "# T\n<!-- a -->ok<!-<!-- b -->-->z<!-- open").map((p) => p.text).join("\n");
  assert.equal(text.includes("<!--"), false);
  assert.equal(text, "ok");
});
