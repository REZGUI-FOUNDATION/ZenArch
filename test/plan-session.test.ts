import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendOutbox, readMessages, writeLink } from "../src/core/chat.ts";
import { ANSWER_PREFIX, sendProbe } from "../src/core/chat-ready.ts";
import { GatewayError } from "../src/core/local-model-client.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { headlessComplete, planComplete, requestText, sessionComplete } from "../src/core/plan-session.ts";
import { fileURLToPath } from "node:url";

function ready() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-plan-session-"));
  writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/w", startedAt: "2026-12-18T10:00:00.000Z" });
  const token = sendProbe(home, "s1", Date.now()) as string;
  appendOutbox(home, "s1", undefined, `${ANSWER_PREFIX}${token}`);
  return home;
}
const turns = [{ role: "system" as const, content: "sys" }, { role: "user" as const, content: "goal" }];

test("the planning request goes to the session by its inbox and the tagged reply comes back (E)", async () => {
  const home = ready();
  try {
    const answer = sessionComplete(home, "s1", undefined, { pollMs: 10 })(turns);
    await new Promise((r) => setTimeout(r, 50));
    const ask = readMessages(home, "s1").find((m) => m.dir === "in");
    assert.ok(ask !== undefined);
    const tag = /PLAN-[0-9a-f]{8}/.exec(ask.text)?.[0] as string;
    const file = /Read (.+\.md) and/.exec(ask.text)?.[1] as string;
    assert.ok(existsSync(file) && readFileSync(file, "utf8").includes("## system\n\nsys"));
    appendOutbox(home, "s1", undefined, "an unrelated reply");
    appendOutbox(home, "s1", undefined, `${tag}: {"goal":"g","steps":[]}`);
    assert.equal(await answer, '{"goal":"g","steps":[]}');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("no answer in time is slow, a stopped plan is stopped, a gone session is unreachable (E)", async () => {
  const home = ready();
  try {
    let t = 0;
    await assert.rejects(sessionComplete(home, "s1", undefined, { pollMs: 1, timeoutMs: 100, now: () => (t += 60), sleep: async () => undefined })(turns), (e: GatewayError) => e.code === "slow");
    const stop = new AbortController();
    stop.abort();
    await assert.rejects(sessionComplete(home, "s1", stop.signal, { pollMs: 1 })(turns), (e: GatewayError) => e.code === "stopped");
    await assert.rejects(sessionComplete(home, "gone", undefined)(turns), (e: GatewayError) => e.code === "unreachable");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("with no Claude Code found, Claude as the assistant plans through a ready channel chat; with none it keeps the no-model path (E)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-plan-session-"));
  try {
    saveSettings(home, { choice: "claude" });
    const none = { bin: () => undefined };
    await assert.rejects(planComplete(home, undefined, none)(turns), (e: GatewayError) => e.code === "no-model");
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/w", startedAt: "2026-12-18T10:00:00.000Z" });
    await assert.rejects(planComplete(home, undefined, none)(turns), (e: GatewayError) => e.code === "no-model", "a link that never answered a check is not a model");
    const token = sendProbe(home, "s1", Date.now()) as string;
    appendOutbox(home, "s1", undefined, `${ANSWER_PREFIX}${token}`);
    const p = planComplete(home, undefined, { pollMs: 10, ...none })(turns);
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(readMessages(home, "s1").some((m) => m.dir === "in" && m.text.startsWith("ZenArch planning request")));
    void p.catch(() => undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the request file names the tag and says how to answer", () => {
  assert.match(requestText(turns, "PLAN-1"), /text starts with "PLAN-1:"/);
});

const FAKE = fileURLToPath(new URL("./fixtures/fake-claude.mjs", import.meta.url));

test("with Claude Code found, Claude as the assistant plans through one headless run: no tool, one turn, no session kept (E)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-plan-session-"));
  try {
    saveSettings(home, { choice: "claude" });
    const bin = { program: process.execPath, prefix: [FAKE] };
    const log = path.join(home, "args.jsonl");
    assert.equal(await headlessComplete(home, bin, undefined, { ...process.env, FAKE_CLAUDE_LOG: log })(turns), "PONG goal");
    const args = (JSON.parse(readFileSync(log, "utf8").trim()) as { args: string[] }).args;
    assert.deepEqual([args[args.indexOf("--tools") + 1], args[args.indexOf("--max-turns") + 1], args.includes("--no-session-persistence"), args[args.indexOf("--append-system-prompt") + 1]], ["", "1", true, "sys"]);
    await assert.rejects(headlessComplete(home, bin, undefined, { ...process.env, FAKE_CLAUDE: "limit" })(turns), (e: GatewayError) => e.code === "quota");
    await assert.rejects(planComplete(home, undefined, { bin: () => ({ program: path.join(home, "none"), prefix: [] }) })(turns), (e: GatewayError) => e.code === "no-model");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
