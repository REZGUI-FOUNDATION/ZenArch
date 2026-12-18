import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { answerMac, newKey } from "../src/sensors/answer-mac.mjs";
import { decide, permissionTools } from "../src/mcp/permission.ts";
import { handleAction, handleMessage } from "../src/mcp/protocol.ts";

const until = async (f: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10));
};
const pendingDir = (home: string) => path.join(home, "decisions", "pending");
const pendingIds = (home: string) => (existsSync(pendingDir(home)) ? readdirSync(pendingDir(home)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)) : []);

function answer(home: string, id: string, behavior: "allow" | "deny", key: string, message?: string): void {
  mkdirSync(path.join(home, "decisions", "answers"), { recursive: true });
  writeFileSync(path.join(home, "decisions", "answers", `${id}.json`), JSON.stringify({ behavior, ...(message === undefined ? {} : { message }), mac: answerMac(key, id, behavior, message) }));
}

test("a request with no rule becomes a card; the signed answer of the cockpit decides it (allow and deny)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-perm-"));
  try {
    const key = newKey(home);
    const ctx = { home, cwd: home, mode: "default", session: "headless-default", pollMs: 10 };
    const asked = decide(ctx, { tool_name: "Bash", input: { command: "npm install left-pad" } });
    await until(() => pendingIds(home).length === 1);
    const [id] = pendingIds(home);
    answer(home, id!, "allow", key);
    assert.deepEqual(await asked, { behavior: "allow" });
    assert.equal(pendingIds(home).length, 0, "the card is gone after the answer");
    const again = decide(ctx, { tool_name: "Bash", input: { command: "npm install left-pad" } });
    await until(() => pendingIds(home).length === 1);
    answer(home, pendingIds(home)[0]!, "deny", key, "not now");
    assert.deepEqual(await again, { behavior: "deny", message: "not now" });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an unsigned answer, no answer in time and a card taken away are all a deny, never an allow", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-perm-"));
  try {
    newKey(home);
    const ctx = { home, cwd: home, mode: "default", session: "s", pollMs: 10 };
    const forged = decide(ctx, { tool_name: "Bash", input: { command: "npm install x" } });
    await until(() => pendingIds(home).length === 1);
    mkdirSync(path.join(home, "decisions", "answers"), { recursive: true });
    writeFileSync(path.join(home, "decisions", "answers", `${pendingIds(home)[0]}.json`), JSON.stringify({ behavior: "allow" }));
    assert.equal((await forged).behavior, "deny");
    assert.equal((await decide({ ...ctx, waitMs: 50 }, { tool_name: "Bash", input: { command: "npm install y" } })).behavior, "deny");
    const gone = decide(ctx, { tool_name: "Bash", input: { command: "npm install z" } });
    await until(() => pendingIds(home).length === 1);
    rmSync(path.join(pendingDir(home), `${pendingIds(home)[0]}.json`));
    assert.deepEqual(await gone, { behavior: "deny", message: "ZenArch: this request is over" });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the policy engine answers first: the fixed deny list refuses at once, with no card", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-perm-"));
  try {
    const out = await decide({ home, cwd: home, mode: "default", session: "s", waitMs: 50 }, { tool_name: "Read", input: { file_path: path.join(home, "decisions", "answer.key") } });
    assert.equal(out.behavior, "deny");
    assert.ok(out.behavior === "deny" && !out.message.includes("nobody answered"), "the engine refused, not the time limit");
    assert.equal((await decide({ home, cwd: home, mode: "default", session: "s" }, { tool_name: "AskUserQuestion", input: {} })).behavior, "deny");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the permission server does not call itself read only", () => {
  const set = permissionTools({ home: "/h", cwd: "/h", mode: "default", session: "s" }, "0.0.0");
  const init = handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, set) as { result: { instructions: string } };
  assert.doesNotMatch(init.result.instructions, /read only/);
  assert.match(init.result.instructions, /permission request/);
});

test("the MCP tool answers with one text block holding the decision JSON and no structured content", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-perm-"));
  try {
    const set = permissionTools({ home, cwd: home, mode: "default", session: "s", waitMs: 30, pollMs: 10 }, "0.0.0");
    const reply = (await handleAction({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "zenarch_permission", arguments: { tool_name: "Bash", input: { command: "npm install q" } } } }, set)) as { result: { content: { type: string; text: string }[]; structuredContent?: unknown } };
    assert.equal(reply.result.content.length, 1);
    assert.equal(reply.result.structuredContent, undefined);
    assert.equal((JSON.parse(reply.result.content[0]!.text) as { behavior: string }).behavior, "deny");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
