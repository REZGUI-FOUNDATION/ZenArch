import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";

import { Journal } from "../src/core/journal.ts";
import { handleMessage } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

function homeWithSession(): string {
  const home = mkdtempSync(path.join(tmpdir(), "zen-mcp-"));
  new Journal(home).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "t1", cwd: "/work/demo" }, { source: "claude-code" });
  return home;
}

type Reply = { id?: unknown; result?: any; error?: { code: number } };
const tools = makeTools(homeWithSession(), "9.9.9");
const ask = (method: string, params?: unknown, id: unknown = 1): Reply =>
  handleMessage({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }, tools) as Reply;
const call = (name: string, args?: unknown): Reply => ask("tools/call", { name, arguments: args });

describe("mcp protocol", () => {
  test("initialize echoes a supported version and falls back otherwise", () => {
    const a = ask("initialize", { protocolVersion: "2025-03-26" });
    assert.equal(a.result.protocolVersion, "2025-03-26");
    assert.deepEqual(a.result.capabilities, { tools: { listChanged: false } });
    assert.deepEqual(a.result.serverInfo, { name: "zenarch", version: "9.9.9" });
    assert.match(a.result.instructions, /read only/);
    assert.equal(ask("initialize", { protocolVersion: "1999-01-01" }).result.protocolVersion, "2025-11-25");
    assert.equal(ask("initialize").result.protocolVersion, "2025-11-25");
  });
  test("notifications get no reply", () => {
    assert.equal(handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, tools), undefined);
    assert.equal(handleMessage({ jsonrpc: "2.0", method: "whatever" }, tools), undefined);
  });
  test("ping returns an empty result", () => assert.deepEqual(ask("ping").result, {}));
  test("tools/list has three read-only tools", () => {
    const list = ask("tools/list").result.tools as { name: string; annotations: { readOnlyHint: boolean }; inputSchema: { type: string; additionalProperties: boolean } }[];
    assert.deepEqual(list.map((t) => t.name), ["zenarch_situation_report", "zenarch_needs_you", "zenarch_recent_activity"]);
    for (const t of list) {
      assert.equal(t.annotations.readOnlyHint, true);
      assert.equal(t.inputSchema.type, "object");
      assert.equal(t.inputSchema.additionalProperties, false);
    }
  });
  test("situation report in markdown and json", () => {
    assert.match(call("zenarch_situation_report", {}).result.content[0].text, /^# Situation report/);
    const json = JSON.parse(call("zenarch_situation_report", { format: "json" }).result.content[0].text);
    assert.ok(json.sessions.some((s: { session: string }) => s.session === "t1"));
    assert.equal(call("zenarch_situation_report", { format: "xml" }).error?.code, -32602);
  });
  test("needs_you and recent_activity", () => {
    const needs = JSON.parse(call("zenarch_needs_you").result.content[0].text);
    assert.ok(Array.isArray(needs.sessions) && Array.isArray(needs.companies));
    const act = JSON.parse(call("zenarch_recent_activity", { limit: 5 }).result.content[0].text);
    assert.ok(Array.isArray(act.items));
    assert.ok(Array.isArray(JSON.parse(call("zenarch_recent_activity", {}).result.content[0].text).items));
  });
  test("errors", () => {
    assert.equal(ask("nope").error?.code, -32601);
    assert.equal(call("nope").error?.code, -32602);
    for (const limit of [0, 101, 1.5, "5"]) assert.equal(call("zenarch_recent_activity", { limit }).error?.code, -32602);
    assert.equal(call("zenarch_needs_you", { x: 1 }).error?.code, -32602);
    assert.equal((handleMessage([{ jsonrpc: "2.0", id: 1, method: "ping" }], tools) as Reply).error?.code, -32600);
    assert.equal((handleMessage("hi", tools) as Reply).error?.code, -32600);
  });
  test("a tool that throws returns isError, not a protocol error", () => {
    const boom = { version: "1", tools: [{ ...tools.tools[0]!, run: () => { throw new Error("disk gone"); } }] };
    const r = handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "zenarch_situation_report" } }, boom) as Reply;
    assert.equal(r.result.isError, true);
    assert.match(r.result.content[0].text, /disk gone/);
  });
});

describe("zenarch mcp over stdio", () => {
  test("every stdout line is JSON-RPC", async () => {
    const home = homeWithSession();
    const child = spawn(process.execPath, [path.resolve("src/cli/zenarch.ts"), "mcp", "--home", home], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    const lines = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "0" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "zenarch_needs_you", arguments: {} } },
    ];
    child.stdin.end(lines.map((l) => JSON.stringify(l)).join("\n") + "\nnot json\n");
    await new Promise((resolve) => child.on("close", resolve));
    const replies = out.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Reply & { jsonrpc: string });
    assert.equal(replies.length, 4);
    for (const r of replies) assert.equal(r.jsonrpc, "2.0");
    assert.deepEqual(replies.map((r) => r.id), [1, 2, 3, null]);
    assert.equal(replies[3]!.error?.code, -32700);
    assert.equal(replies[1]!.result.tools.length, 3);
  });
});
