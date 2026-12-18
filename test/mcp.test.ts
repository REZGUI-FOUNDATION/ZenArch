import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { pbkdf2 } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, test } from "node:test";

import { appendInbox, isLive, readLink, readMessages } from "../src/core/chat.ts";
import { channelPump, channelSession } from "../src/mcp/channel.ts";
import { serveStdio } from "../src/mcp/stdio.ts";

import { Journal } from "../src/core/journal.ts";
import { handleMessage } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";

const PENDING = "11111111-1111-4111-8111-111111111111";

function homeWithSession(): string {
  const home = mkdtempSync(path.join(tmpdir(), "zen-mcp-"));
  new Journal(home).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "t1", cwd: "/work/demo" }, { source: "claude-code" });
  mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
  const ts = new Date(Date.now() - 10_000);
  writeFileSync(path.join(home, "decisions", "pending", `${PENDING}.json`), JSON.stringify(pendingRequest(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "t1", cwd: "/work/demo", tool_name: "Bash", tool_input: { command: "ls" } }), PENDING, ts, 60_000)));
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
  test("tools/list has only read-only tools", () => {
    const list = ask("tools/list").result.tools as { name: string; annotations: { readOnlyHint: boolean }; inputSchema: { type: string; additionalProperties: boolean } }[];
    assert.deepEqual(list.map((t) => t.name), ["zenarch_situation_report", "zenarch_needs_you", "zenarch_pending_decisions", "zenarch_recent_activity", "zenarch_agents", "zenarch_open_problems", "zenarch_help", "zenarch_health"]);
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
  test("agents lists the register with heartbeat and queue, and takes no argument", () => {
    const reg = JSON.parse(call("zenarch_agents").result.content[0].text) as { agents: { id: string; heartbeat: string; queue: number }[] };
    assert.deepEqual(reg.agents.map((a) => [a.id, a.queue]), [["session:t1", 0]]);
    assert.ok(["live", "quiet", "unknown", "gone"].includes(reg.agents[0]!.heartbeat));
    assert.equal(call("zenarch_agents", { x: 1 }).error?.code, -32602);
  });
  test("pending_decisions lists the request with its age and no full path", () => {
    const { pending } = JSON.parse(call("zenarch_pending_decisions").result.content[0].text);
    assert.equal(pending.length, 1);
    assert.deepEqual([pending[0].id, pending[0].tool, pending[0].input, pending[0].session, pending[0].project], [PENDING, "Bash", { command: "ls" }, "t1", "demo"]);
    assert.ok(pending[0].ageSeconds >= 10 && pending[0].ageSeconds < 60);
    assert.equal(JSON.stringify(pending).includes("/work/demo"), false);
    assert.equal(call("zenarch_pending_decisions", { x: 1 }).error?.code, -32602);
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
    assert.equal(replies[1]!.result.tools.length, 8);
  });
});

describe("channel mode (#115)", () => {
  const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } };

  test("off: no experimental capability, no zenarch_reply, server/discover not found", () => {
    const r = ask("initialize", { protocolVersion: "2025-11-25" });
    assert.equal(r.result.capabilities.experimental, undefined);
    assert.ok(!(ask("tools/list").result.tools as { name: string }[]).some((t) => t.name === "zenarch_reply"));
    assert.equal(ask("server/discover").error?.code, -32601);
    assert.equal(channelSession({ CLAUDE_CODE_SESSION_ID: "s1" }), undefined);
    assert.equal(channelSession({ ZENARCH_CHAT: "1", CLAUDE_CODE_SESSION_ID: "../x" }), undefined);
    assert.equal(channelSession({ ZENARCH_CHAT: "1", CLAUDE_CODE_SESSION_ID: "s1" }), "s1");
  });

  test("on: capability, tool, inbox line becomes a notification, reply lands in outbox, link removed", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-chan-"));
    try {
      const set = makeTools(home, "9.9.9", "s1");
      const r = handleMessage(init, set) as Reply & { result: { instructions: string } };
      assert.deepEqual(r.result.capabilities.experimental, { "claude/channel": {} });
      assert.match(r.result.instructions, /zenarch_reply/);
      const input = new PassThrough();
      const output = new PassThrough();
      let out = "";
      output.on("data", (d: Buffer) => (out += d.toString()));
      const done = serveStdio(set, input, output, channelPump(home, "s1", "/w"));
      const write = (o: object): boolean => input.write(JSON.stringify(o) + "\n");
      const waitFor = async (f: () => boolean): Promise<void> => {
        for (let i = 0; i < 100 && !f(); i++) await new Promise((res) => setTimeout(res, 50));
        assert.ok(f(), out);
      };
      appendInbox(home, "s1", "old message");
      write({ jsonrpc: "2.0", method: "notifications/initialized" });
      await waitFor(() => isLive(home, "s1"));
      assert.equal(readLink(home, "s1")?.cwd, "/w");
      const fresh = appendInbox(home, "s1", "hello claude");
      await waitFor(() => out.includes("notifications/claude/channel"));
      const note = JSON.parse(out.split("\n").filter(Boolean)[0]!);
      assert.deepEqual(note, { jsonrpc: "2.0", method: "notifications/claude/channel", params: { content: "hello claude", meta: { chat_id: "s1" } } });
      assert.ok(fresh.id);
      write({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "zenarch_reply", arguments: { chat_id: "s1", text: "hi board" } } });
      write({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "zenarch_reply", arguments: { chat_id: "other", text: "x" } } });
      write({ jsonrpc: "2.0", id: 7, method: "tools/list" });
      await waitFor(() => out.includes('"id":7'));
      const replies = out.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Reply);
      assert.equal(replies.find((x) => x.id === 5)?.result.content[0].text, "sent");
      assert.equal(replies.find((x) => x.id === 6)?.error?.code, -32602);
      const tool = (replies.find((x) => x.id === 7)?.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[]).find((t) => t.name === "zenarch_reply");
      assert.equal(tool?.annotations.readOnlyHint, false);
      assert.deepEqual(readMessages(home, "s1").map((m) => [m.dir, m.text]), [["in", "old message"], ["in", "hello claude"], ["out", "hi board"]]);
      assert.equal(out.includes("old message"), false);
      input.end();
      await done;
      assert.equal(isLive(home, "s1"), false);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("a message written right after the pump starts is still sent (P1-068)", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-chan-"));
    const sent: unknown[] = [];
    // A busy thread pool (as on a loaded CI runner) delays any async first stat until after the write below.
    const busy = Array.from({ length: 8 }, () => new Promise((res) => pbkdf2("x", "y", 100000, 32, "sha256", res)));
    const stop = channelPump(home, "s2", "/w")((m) => void sent.push(m));
    try {
      appendInbox(home, "s2", "right away");
      await Promise.all(busy);
      for (let i = 0; i < 60 && sent.length === 0; i++) await new Promise((res) => setTimeout(res, 50));
      assert.equal(sent.length, 1);
    } finally {
      stop();
      rmSync(home, { recursive: true, force: true });
    }
  });
});
