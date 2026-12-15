// Task P5-026: the ACP stdio JSON-RPC link (client side).
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";

import { AcpLink, METHOD_NOT_FOUND } from "../src/adapters/acp/rpc.ts";

function pair(onPermission: (p: unknown) => Promise<unknown> = async () => ({ outcome: { outcome: "cancelled" } })) {
  const toAgent = new PassThrough();
  const fromAgent = new PassThrough();
  const sent: Record<string, unknown>[] = [];
  toAgent.on("data", (c: Buffer) => c.toString().split("\n").filter(Boolean).forEach((l) => sent.push(JSON.parse(l))));
  const updates: unknown[] = [];
  const problems: string[] = [];
  const link = new AcpLink(fromAgent, toAgent, { update: (p) => updates.push(p), permission: onPermission, problem: (w) => problems.push(w) });
  const agent = (m: object | string) => fromAgent.write(`${typeof m === "string" ? m : JSON.stringify(m)}\n`);
  return { link, sent, updates, problems, agent, fromAgent };
}
const tick = () => new Promise((r) => setImmediate(r));

describe("ACP link (P5-026)", () => {
  it("sends client requests and resolves results and errors by id", async () => {
    const t = pair();
    const init = t.link.request("initialize", { protocolVersion: 1 });
    const prompt = t.link.request("session/prompt", { sessionId: "s", prompt: [] });
    await tick();
    assert.deepEqual(t.sent.map((m) => [m["id"], m["method"]]), [[1, "initialize"], [2, "session/prompt"]]);
    t.agent({ jsonrpc: "2.0", id: 2, result: { stopReason: "end_turn" } });
    t.agent({ jsonrpc: "2.0", id: 1, error: { code: -1, message: "bad version" } });
    assert.deepEqual(await prompt, { stopReason: "end_turn" });
    await assert.rejects(init, /bad version/);
    await assert.rejects(t.link.request("fs/read_text_file" as never, {}), /not a client method/);
    t.link.notify("session/cancel", { sessionId: "s" });
    await tick();
    assert.equal(t.sent.at(-1)!["method"], "session/cancel");
  });

  it("passes updates on, answers permission through the handler, refuses every other agent request", async () => {
    const t = pair(async (p) => ({ outcome: { outcome: "selected", optionId: "reject" }, seen: p }));
    t.agent({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update: { sessionUpdate: "plan" } } });
    t.agent({ jsonrpc: "2.0", id: 7, method: "session/request_permission", params: { sessionId: "s" } });
    t.agent({ jsonrpc: "2.0", id: 8, method: "fs/write_text_file", params: { path: "/etc/x" } });
    t.agent({ jsonrpc: "2.0", id: 9, method: "terminal/create", params: {} });
    t.agent("not json");
    t.agent("x".repeat(1024 * 1024 + 1));
    await tick();
    await tick();
    assert.deepEqual(t.updates, [{ sessionId: "s", update: { sessionUpdate: "plan" } }]);
    const byId = (id: number) => t.sent.find((m) => m["id"] === id)!;
    assert.deepEqual(byId(7)["result"], { outcome: { outcome: "selected", optionId: "reject" }, seen: { sessionId: "s" } });
    assert.equal((byId(8)["error"] as { code: number }).code, METHOD_NOT_FOUND);
    assert.equal((byId(9)["error"] as { code: number }).code, METHOD_NOT_FOUND);
    assert.deepEqual(t.problems, ["a line that is not JSON", "line over 1 MiB dropped"]);
  });

  it("pending requests fail when the agent closes the link", async () => {
    const t = pair();
    const p = t.link.request("session/new", { cwd: "/w" });
    t.fromAgent.end();
    await assert.rejects(p, /closed the link/);
    await assert.rejects(t.link.request("session/new", {}), /closed the link/);
  });
});
