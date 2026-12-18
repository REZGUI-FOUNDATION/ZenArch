// P6-137: the MCP tools zenarch_help and zenarch_health, and `zenarch help <question>`.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { runHelp } from "../src/cli/help.ts";
import { ProblemLog } from "../src/core/problem-log.ts";
import { handleMessage } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

type Reply = { result?: { content: { text: string }[] }; error?: { code: number } };
const call = (home: string, name: string, args: unknown): Reply =>
  handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, makeTools(home, "9.9.9")) as Reply;

test("zenarch_help returns handbook passages; empty or odd arguments are refused", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-help-"));
  try {
    const text = call(home, "zenarch_help", { topic: "how do I connect a model" }).result!.content[0]!.text;
    assert.match(text, /\(page \w+/);
    assert.equal(call(home, "zenarch_help", { topic: "" }).error?.code, -32602);
    assert.equal(call(home, "zenarch_help", {}).error?.code, -32602);
    assert.equal(call(home, "zenarch_help", { topic: "x", more: 1 }).error?.code, -32602);
    assert.match(call(home, "zenarch_help", { topic: "qqqzzz" }).result!.content[0]!.text, /Nothing in the handbook matches/);
    assert.deepEqual(readdirSync(home), [], "the tool created nothing in the data home");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("zenarch_health reads the data home only, says so, and creates nothing", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-health-"));
  try {
    const quiet = JSON.parse(call(home, "zenarch_health", {}).result!.content[0]!.text) as { state: string; basis: string; open: unknown[] };
    assert.equal(quiet.state, "ok");
    assert.match(quiet.basis, /not read here/);
    assert.equal(call(home, "zenarch_health", { x: 1 }).error?.code, -32602);
    assert.deepEqual(readdirSync(home), []);
    new ProblemLog(home).report("ZEN-CHAT-02");
    const bad = JSON.parse(call(home, "zenarch_health", {}).result!.content[0]!.text) as { state: string; open: { code: string }[] };
    assert.notEqual(bad.state, "ok");
    assert.equal(bad.open[0]!.code, "ZEN-CHAT-02");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("both tools are read only", () => {
  const home = path.join(tmpdir(), "zen-none");
  for (const t of makeTools(home, "1").tools.filter((x) => x.name === "zenarch_help" || x.name === "zenarch_health")) assert.equal(t.annotations.readOnlyHint, true);
});

test("zenarch help: no words the command list; a question the handbook; nothing found exits 1", () => {
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (s: string) => void out.push(s), err: (s: string) => void err.push(s) };
  assert.equal(runHelp([], io), 0);
  assert.match(out.join("\n"), /^Usage: zenarch/);
  out.length = 0;
  assert.equal(runHelp(["how", "do", "I", "connect"], io), 0);
  assert.match(out.join("\n"), /\(page \w+/);
  assert.equal(runHelp(["qqqzzz"], io), 1);
  assert.match(err.join("\n"), /Pages:/);
  assert.equal(runHelp(["x".repeat(301)], io), 2);
});
