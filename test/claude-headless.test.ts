import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { failureOf, findClaude, lastCheck, parseLine, PERMISSION_TOOL, permissionConfig, runArgs, runEnv, saveCheck, saveSession, sessionOf } from "../src/core/claude-headless.ts";
import { runClaude, runsNow } from "../src/core/claude-run.ts";

const FAKE = fileURLToPath(new URL("./fixtures/fake-claude.mjs", import.meta.url));
const bin = { program: process.execPath, prefix: [FAKE] };
const SID = "11111111-2222-4333-8444-555555555555";

test("the argument list: stream-json, resume, mode, the permission tool, and a prompt that is never a flag", () => {
  const a = runArgs({ prompt: "-rf everything", resume: SID, mode: "acceptEdits", mcpConfig: "{}" });
  assert.deepEqual(a.slice(0, 5), ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"]);
  assert.deepEqual(a.slice(a.indexOf("--resume"), a.indexOf("--resume") + 2), ["--resume", SID]);
  assert.ok(a.includes("--strict-mcp-config") && a[a.indexOf("--permission-prompt-tool") + 1] === PERMISSION_TOOL);
  assert.equal(a.at(-1), " -rf everything");
  assert.ok(!runArgs({ prompt: "hi", mode: "default" }).includes("--permission-mode"), "default needs no flag");
  assert.throws(() => runArgs({ prompt: "hi", resume: "not-a-uuid" }));
  const cfg = JSON.parse(permissionConfig("node", "cli.ts", "/h", { A: "1" })) as { mcpServers: Record<string, { args: string[] }> };
  assert.deepEqual(cfg.mcpServers["zenarch_permission"]?.args, ["cli.ts", "mcp", "--permission", "--home", "/h"]);
});

test("a chat run also gets ZenArch's own read tools: the read server in the same config, allowed with no card, strict config kept", () => {
  const cfg = JSON.parse(permissionConfig("node", "cli.ts", "/h", { A: "1" })) as { mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }> };
  assert.deepEqual(Object.keys(cfg.mcpServers).sort(), ["zenarch", "zenarch_permission"]);
  assert.equal(cfg.mcpServers["zenarch"]?.command, "node");
  assert.deepEqual(cfg.mcpServers["zenarch"]?.args, ["cli.ts", "mcp", "--home", "/h"]);
  assert.deepEqual(cfg.mcpServers["zenarch"]?.env, { ZENARCH_HOME: "/h", ZENARCH_CHAT: "0" }, "never a channel, so no write tool");
  const a = runArgs({ prompt: "hi", mcpConfig: "{}" });
  assert.equal(a[a.indexOf("--allowedTools") + 1], "mcp__zenarch");
  assert.ok(a[a.indexOf("--allowedTools") + 2]?.startsWith("--") && a[a.indexOf("--mcp-config") + 2] === "--strict-mcp-config", "a list flag is never followed by the prompt");
  assert.ok(!runArgs({ prompt: "hi" }).includes("--allowedTools"), "no read server, no allow");
});

test("the environment: no Claude Code or Anthropic variable, the Git Bash path kept, the hook told to stand aside", () => {
  const env = runEnv({ PATH: "/bin", CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "http://x", CLAUDE_CODE_GIT_BASH_PATH: "C:/git/bash.exe" }, "/home/z");
  assert.deepEqual(Object.keys(env).sort(), ["CLAUDE_CODE_GIT_BASH_PATH", "PATH", "ZENARCH_DECIDE_WAIT_MS", "ZENARCH_HOME"]);
  assert.equal(env["ZENARCH_DECIDE_WAIT_MS"], "0");
});

test("stream-json lines: init, deltas, tools, a subagent skipped, retries and the result", () => {
  assert.deepEqual(parseLine(JSON.stringify({ type: "system", subtype: "init", session_id: SID })), { kind: "init", sessionId: SID });
  assert.deepEqual(parseLine(JSON.stringify({ type: "stream_event", event: { delta: { type: "text_delta", text: "hi" } } })), { kind: "delta", text: "hi" });
  assert.equal(parseLine(JSON.stringify({ type: "assistant", parent_tool_use_id: "t", message: { content: [{ type: "text", text: "x" }] } })), undefined);
  assert.deepEqual(parseLine(JSON.stringify({ type: "system", subtype: "api_retry", error: "rate_limit" })), { kind: "retry", error: "rate_limit" });
  assert.equal(parseLine("not json"), undefined);
});

test("failures are read from Claude's own words: sign-in, limit, the rest", () => {
  const r = (text: string) => ({ result: { isError: true, subtype: "success", text }, retries: [], exitCode: 1, stderr: "" });
  assert.equal(failureOf(r("Not logged in · Please run /login")), "claude-signin");
  assert.equal(failureOf(r("You've hit your weekly limit · resets Mon 12:00am")), "claude-limit");
  assert.equal(failureOf(r("boom")), "claude-failed");
  assert.equal(failureOf({ retries: ["authentication_failed"], exitCode: 1, stderr: "" }), "claude-signin");
  assert.equal(failureOf({ retries: [], exitCode: null, stderr: "", spawnError: "ENOENT" }), "claude-missing");
  assert.equal(failureOf({ result: { isError: false, subtype: "success", text: "ok" }, retries: [], exitCode: 0, stderr: "" }), undefined);
});

test("a run with the fake claude streams the reply, keeps the session id and passes the clean environment", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-headless-"));
  const log = path.join(dir, "log.jsonl");
  try {
    const deltas: string[] = [];
    const out = await runClaude({ bin, args: runArgs({ prompt: "hello" }), cwd: dir, env: runEnv({ ...process.env, CLAUDECODE: "1", FAKE_CLAUDE_LOG: log, FAKE_CLAUDE: "tool" }, dir), onEvent: (e) => e.kind === "delta" && deltas.push(e.text) });
    assert.deepEqual(out, { ok: true, text: "Looking.\n\nPONG hello", sessionId: SID });
    assert.equal(deltas.join(""), "Looking.\n\nPONG hello", "the subagent's words are not part of the reply");
    const seen = JSON.parse(readFileSync(log, "utf8").trim()) as { env: string[] };
    assert.ok(!seen.env.includes("CLAUDECODE") && seen.env.includes("ZENARCH_HOME"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a run that is not signed in, at its limit, broken, stopped or too slow gives its code", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-headless-"));
  const go = (mode: string, extra: { signal?: AbortSignal; limitMs?: number } = {}) => runClaude({ bin, args: runArgs({ prompt: "x" }), cwd: dir, env: runEnv({ ...process.env, FAKE_CLAUDE: mode }, dir), ...extra });
  try {
    const codes = [await go("signin"), await go("limit"), await go("crash")].map((o) => (o.ok ? "ok" : o.code));
    assert.deepEqual(codes, ["claude-signin", "claude-limit", "claude-failed"]);
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 300);
    const stopped = await go("slow", { signal: stop.signal });
    assert.equal(stopped.ok ? "ok" : stopped.code, "stopped");
    const slow = await go("slow", { limitMs: 300 });
    assert.equal(slow.ok ? "ok" : slow.code, "claude-slow");
    const missing = await runClaude({ bin: { program: path.join(dir, "no-such-claude"), prefix: [] }, args: ["-p", "x"], cwd: dir, env: {} });
    assert.equal(missing.ok ? "ok" : missing.code, "claude-missing");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("slots: a full chat slot answers claude-busy, while a plan and the check have their own slot", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-headless-"));
  try {
    const stop = new AbortController();
    const first = runClaude({ bin, args: runArgs({ prompt: "x" }), cwd: dir, env: runEnv({ ...process.env, FAKE_CLAUDE: "slow" }, dir), signal: stop.signal }, "chat", 1);
    const second = await runClaude({ bin, args: runArgs({ prompt: "y" }), cwd: dir, env: runEnv(process.env, dir) }, "chat", 1);
    assert.equal(second.ok ? "ok" : second.code, "claude-busy");
    const plan = await runClaude({ bin, args: runArgs({ prompt: "p" }), cwd: dir, env: runEnv(process.env, dir) }, "plan");
    const check = await runClaude({ bin, args: runArgs({ prompt: "c" }), cwd: dir, env: runEnv(process.env, dir) }, "check");
    assert.deepEqual([plan.ok, check.ok], [true, true], "the chat never blocks a plan or the check");
    assert.equal(runsNow("chat"), 1);
    stop.abort();
    await first;
    assert.equal(runsNow(), 0, "every slot is free again");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the binary: an .exe on the PATH, or the npm package's .exe next to a Windows shim, never the shim itself", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-headless-"));
  try {
    writeFileSync(path.join(dir, "claude.cmd"), "@echo off\n");
    const e = { env: { PATH: dir, PATHEXT: ".EXE;.CMD" }, home: dir, platform: "win32" as const };
    assert.equal(findClaude(e), undefined, "a shim alone cannot run without a shell");
    const pkg = path.join(dir, "node_modules", "@anthropic-ai", "claude-code");
    mkdirSync(path.join(pkg, "bin"), { recursive: true });
    writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ bin: { claude: "bin/claude.exe" } }));
    writeFileSync(path.join(pkg, "bin", "claude.exe"), "");
    assert.equal(findClaude(e)?.program, path.join(pkg, "bin", "claude.exe"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the store keeps one Claude session per thread and the last check", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-headless-"));
  try {
    saveSession(home, "default", SID);
    assert.equal(sessionOf(home, "default"), SID);
    saveCheck(home, { ok: true, at: "2026-12-18T10:00:00.000Z" });
    assert.equal(sessionOf(home, "default"), SID, "a check keeps the threads");
    assert.equal(lastCheck(home)?.ok, true);
    saveSession(home, "default", undefined);
    assert.equal(sessionOf(home, "default"), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the silence limit: lines keep a run alive, a subagent's too; silence ends it; an open card stops the clock", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-headless-"));
  const go = (mode: string, extra: { silenceMs?: number; paused?: () => boolean } = {}, span = "600") => runClaude({ bin, args: runArgs({ prompt: "x" }), cwd: dir, env: runEnv({ ...process.env, FAKE_CLAUDE: mode, FAKE_CLAUDE_FOR: span, FAKE_CLAUDE_EVERY: "40" }, dir), ...extra });
  try {
    const drip = await go("drip", { silenceMs: 300 });
    assert.equal(drip.ok ? drip.text : drip.code, "PONG x", "subagent lines every 40 ms keep a 600 ms run alive under a 300 ms silence limit");
    const late = await go("late", { silenceMs: 300 }, "1500");
    assert.equal(late.ok ? "ok" : late.code, "claude-slow", "1.5 s of silence ends the run");
    const asked = await go("late", { silenceMs: 300, paused: () => true }, "900");
    assert.equal(asked.ok ? asked.text : asked.code, "PONG x", "while a card waits for the person, silence is no fault");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
