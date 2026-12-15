// Task P4-032: MCP tool results and channel messages pass the send gate on their way to the agent session.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { appendInbox } from "../src/core/chat.ts";
import { Journal } from "../src/core/journal.ts";
import { channelPump } from "../src/mcp/channel.ts";
import { handleMessage } from "../src/mcp/protocol.ts";
import { makeTools } from "../src/mcp/tools.ts";

const fakeKey = ["sk", "ant", "q".repeat(32)].join("-");
const auditText = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("send gate on MCP tools and the channel (P4-032)", () => {
  it("a tool result holding a secret is replaced and audited; a clean one passes", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-gate-mcp-"));
    new Journal(home).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "t1", cwd: `/work/${fakeKey}` }, { source: "claude-code" });
    const reply = handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "zenarch_situation_report", arguments: { format: "json" } } }, makeTools(home, "9.9.9")) as { result: { content: { text: string }[] } };
    assert.equal(reply.result.content[0]!.text, "[held back: protected data]");
    assert.match(auditText(home), /"action":"send\.held".*"target":"mcp-tools"|"target":"mcp-tools".*"action":"send\.held"/);
    assert.equal(auditText(home).includes(fakeKey), false);
    const clean = mkdtempSync(path.join(tmpdir(), "zen-gate-mcp-"));
    const ok = handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_situation_report", arguments: {} } }, makeTools(clean, "9.9.9")) as { result: { content: { text: string }[] } };
    assert.match(ok.result.content[0]!.text, /Situation report/);
  });

  it("a board message holding a secret reaches the session as the placeholder", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-gate-chan-"));
    const sent: { params: { content: string } }[] = [];
    const stop = channelPump(home, "s1", "/w")((m) => void sent.push(m as never));
    try {
      appendInbox(home, "s1", `here is ${fakeKey}`);
      appendInbox(home, "s1", "and a plain one");
      for (let i = 0; i < 100 && sent.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(sent.map((m) => m.params.content), ["[held back: protected data]", "and a plain one"]);
      assert.match(auditText(home), /"target":"agent-session"/);
      assert.equal(auditText(home).includes(fakeKey), false);
    } finally {
      stop();
    }
  });
});
