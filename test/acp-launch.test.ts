// Task P5-029 (board 15/12/2026, Q11): ZenArch starts only agents from the human's list, never Claude;
// each launch is audited; a permission request with no answer is rejected.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AcpAgentRefused, readAcpAgents, refusedEntry, saveAcpAgents } from "../src/adapters/acp/agents.ts";
import { foldAcp } from "../src/adapters/acp/fold.ts";
import { agentEnv, launchAcp } from "../src/adapters/acp/launch.ts";
import { Journal } from "../src/core/journal.ts";

// A fake agent: answers initialize and session/new; on a prompt it sends one update, asks one permission,
// and ends its turn with the option the client picked.
const FAKE = `import { createInterface } from "node:readline";
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
let prompt;
createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") send({ id: m.id, result: { protocolVersion: 1 } });
  else if (m.method === "session/new") send({ id: m.id, result: { sessionId: "s-" + m.params.cwd.length } });
  else if (m.method === "session/prompt") {
    prompt = m.id;
    send({ method: "session/update", params: { sessionId: m.params.sessionId, update: { sessionUpdate: "tool_call", status: "pending" } } });
    send({ id: "perm-1", method: "session/request_permission", params: { sessionId: m.params.sessionId, toolCall: { title: "rm -rf build" }, options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }] } });
  } else if (m.id === "perm-1") send({ id: prompt, result: { stopReason: "picked-" + (m.result.outcome.optionId ?? "none") } });
});`;

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("ACP launch from the human's list (P5-029)", () => {
  it("only the human edits the list, and Claude is never on it", () => {
    const home = temp("zen-acp-list-");
    assert.throws(() => saveAcpAgents(home, { kind: "agent", id: "x" }, [{ name: "g", command: "gemini", args: ["--acp"] }]), AcpAgentRefused);
    for (const bad of [{ command: "claude", args: [] }, { command: "C:\\bin\\claude.exe", args: [] }, { command: "npx", args: ["@zed-industries/claude-code-acp"] }]) {
      assert.ok(refusedEntry(bad), JSON.stringify(bad));
      assert.throws(() => saveAcpAgents(home, { kind: "human" }, [{ name: "c", ...bad }]), AcpAgentRefused);
    }
    assert.equal(refusedEntry({ command: "gemini", args: ["--acp"] }), undefined);
    saveAcpAgents(home, { kind: "human" }, [{ name: "gemini", command: "gemini", args: ["--acp"] }]);
    assert.deepEqual(readAcpAgents(home), [{ name: "gemini", command: "gemini", args: ["--acp"] }]);
    assert.match(audit(home), /acp\.agents\.refused.*acp\.agents\.change/s);
    assert.deepEqual(agentEnv({ PATH: "/bin", ZENARCH_HOME: "/h", zenarch_token: "t" }), { PATH: "/bin" });
  });

  it("starts a listed agent, audits it, and rejects a permission nobody answered", async () => {
    const home = temp("zen-acp-run-");
    const dir = temp("zen-acp-agent-");
    writeFileSync(path.join(dir, "fake.mjs"), FAKE);
    await assert.rejects(launchAcp(home, "fake", dir), /not on the ACP agent list/);
    saveAcpAgents(home, { kind: "human" }, [{ name: "fake", command: process.execPath, args: [path.join(dir, "fake.mjs")] }]);
    const run = await launchAcp(home, "fake", dir, { waitMs: 50 });
    assert.match(run.agentSession, /^s-\d+$/);
    assert.equal(await run.prompt("clean up"), "picked-no", "no answer means reject_once");
    run.stop();
    for (let i = 0; i < 100 && !foldAcp(new Journal(home).readAll().records)[0]?.ended; i++) await new Promise((r) => setTimeout(r, 20));
    const [row] = foldAcp(new Journal(home).readAll().records);
    assert.equal(row?.agent, "fake");
    assert.equal(row?.ended, true);
    assert.equal(row?.stopReason, "picked-no");
    assert.match(audit(home), /"action":"acp\.launch".*"folder"/);
    const types = new Journal(home).readAll().records.map((r) => r.type);
    for (const t of ["acp.start", "acp.prompt", "acp.update", "acp.permission", "acp.permission-answered", "acp.stop", "acp.exit"]) assert.ok(types.includes(t), t);
  });
});
