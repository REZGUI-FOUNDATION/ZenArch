// Milestone M5-B (task P5-030): two ACP agents ZenArch started show in the agent register,
// with their state from protocol signals.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { saveAcpAgents } from "../src/adapters/acp/agents.ts";
import { launchAcp } from "../src/adapters/acp/launch.ts";
import { AcpBoard, acpSnapshot } from "../src/adapters/acp/snapshot.ts";
import { AGENTS_RECORD, foldAgents } from "../src/core/agents.ts";
import { Journal } from "../src/core/journal.ts";
import { buildRegister } from "../src/core/register.ts";

// A fake agent that answers the handshake and ends each prompt turn at once.
const FAKE = `import { createInterface } from "node:readline";
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") send({ id: m.id, result: { protocolVersion: 1 } });
  else if (m.method === "session/new") send({ id: m.id, result: { sessionId: "s1" } });
  else if (m.method === "session/prompt") {
    send({ method: "session/update", params: { sessionId: "s1", update: { sessionUpdate: "agent_message_chunk" } } });
    send({ id: m.id, result: { stopReason: "end_turn" } });
  }
});`;

describe("ACP agents in the register (P5-030, milestone M5-B)", () => {
  it("two fake agents started from the list are two register rows from the acp source", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-acp-reg-"));
    const dir = mkdtempSync(path.join(tmpdir(), "zen-acp-fake-"));
    writeFileSync(path.join(dir, "fake.mjs"), FAKE);
    const cmd = { command: process.execPath, args: [path.join(dir, "fake.mjs")] };
    saveAcpAgents(home, { kind: "human" }, [{ name: "alpha", ...cmd }, { name: "beta", ...cmd }]);
    const journal = new Journal(home);
    const board = new AcpBoard(journal);
    const a = await launchAcp(home, "alpha", dir, { board });
    const b = await launchAcp(home, "beta", dir, { board });
    assert.equal(await a.prompt("hello"), "end_turn");
    const records = journal.readAll().records;
    const rows = buildRegister([], foldAgents(records)).filter((r) => r.tool === "acp");
    assert.deepEqual(rows.map((r) => [r.name, r.kind, r.container, r.ended]), [["alpha", "company-agent", "ACP agents", false], ["beta", "company-agent", "ACP agents", false]]);
    const snapshots = records.filter((r) => r.type === AGENTS_RECORD).length;
    assert.ok(snapshots >= 2 && snapshots < records.filter((r) => r.type.startsWith("acp.")).length, "journaled on change only");
    a.stop();
    b.stop();
  });

  it("maps fold states: needs-you is an approval, stuck carries its error", () => {
    const base = { waiting: [], lastTs: "2026-12-15T10:00:00Z", ended: false };
    const snap = acpSnapshot([{ session: "s1", agent: "x", state: "needs-you", ...base, waiting: ["r1"] }, { session: "s2", state: "stuck", error: "boom", ...base }]);
    assert.deepEqual(snap.agents.map((r) => [r.name, r.state, r.needsYou?.reason, r.error]), [["x", "idle", "approval", undefined], ["ACP agent", "stuck", undefined, "boom"]]);
    assert.equal(snap.pendingApprovals, 1);
  });
});
