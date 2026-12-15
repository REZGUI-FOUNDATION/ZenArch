// Milestone M3-E (P3-046, P3-047): a second session on a locked file is refused, then gets it after the
// first session ends or its lease ends. The hook runs as Claude Code runs it: `node lock.mjs` with stdin.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { handle } from "../src/sensors/lock.mjs";
import { LEASE_MS } from "../src/sensors/locks.mjs";

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "sensors", "lock.mjs");
const t0 = new Date("2026-12-15T10:00:00Z");
const edit = (session: string, cwd: string, file: string, tool = "Edit"): string =>
  JSON.stringify({ session_id: session, cwd, hook_event_name: "PreToolUse", tool_name: tool, tool_input: { file_path: file } });

test("session B is refused on A's file, then gets it after A ends or after the lease (milestone M3-E)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lockhook-"));
  const cwd = path.join(home, "project");
  const file = path.join(cwd, "src", "a.ts");
  try {
    assert.equal(handle(edit("A", cwd, file), home, t0), "", "A takes the lock and the edit goes on");
    const denied = JSON.parse(handle(edit("B", cwd, file, "Write"), home, t0)) as { hookSpecificOutput: Record<string, string> };
    assert.equal(denied.hookSpecificOutput["hookEventName"], "PreToolUse");
    assert.equal(denied.hookSpecificOutput["permissionDecision"], "deny");
    assert.match(denied.hookSpecificOutput["permissionDecisionReason"] ?? "", /a\.ts is locked by another agent session until \d\d:\d\d/);
    assert.equal(handle(edit("A", cwd, file), home, new Date(t0.getTime() + 60_000)), "", "A renews");
    assert.equal(handle(JSON.stringify({ session_id: "A", hook_event_name: "SessionEnd", reason: "other" }), home, t0), "");
    assert.equal(handle(edit("B", cwd, file), home, t0), "", "B gets it after A's session ended");
    assert.notEqual(handle(edit("C", cwd, file), home, t0), "", "C is refused while B holds it");
    assert.equal(handle(edit("C", cwd, file), home, new Date(t0.getTime() + LEASE_MS + 1)), "", "C gets it when B's lease ends");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("other tools, files outside the folder and bad input are let through", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lockhook-"));
  const cwd = path.join(home, "project");
  try {
    handle(edit("A", cwd, path.join(cwd, "x.ts")), home, t0);
    const other = (s: string) => handle(s, home, t0);
    assert.equal(other(JSON.stringify({ session_id: "B", cwd, hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: path.join(cwd, "x.ts") } })), "");
    assert.equal(other(edit("B", cwd, path.join(home, "elsewhere.ts"))), "", "outside the session's folder: not locked, not refused");
    assert.equal(other(edit("B", cwd, "relative.ts")), "");
    assert.equal(other("not json"), "");
    assert.equal(other(JSON.stringify({ hook_event_name: "PreToolUse" })), "", "no session id");
    assert.notEqual(other(JSON.stringify({ session_id: "B", cwd, hook_event_name: "PreToolUse", tool_name: "NotebookEdit", tool_input: { notebook_path: path.join(cwd, "x.ts") } })), "", "a notebook path counts too");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("as a process: the deny JSON on stdout, exit 0; a broken home fails open", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-lockhook-"));
  const cwd = path.join(home, "p");
  const file = path.join(cwd, "a.ts");
  try {
    const run = (input: string, env: Record<string, string>) => spawnSync(process.execPath, [HOOK], { input, env: { ...process.env, ...env }, encoding: "utf8" });
    assert.equal(run(edit("A", cwd, file), { ZENARCH_HOME: home }).stdout, "");
    const b = run(edit("B", cwd, file), { ZENARCH_HOME: home });
    assert.equal(b.status, 0);
    assert.equal(JSON.parse(b.stdout).hookSpecificOutput.permissionDecision, "deny");
    const bad = run(edit("B", cwd, file), { ZENARCH_HOME: "relative/home" });
    assert.equal(bad.status, 0);
    assert.equal(bad.stdout, "", "a relative ZENARCH_HOME writes nothing and refuses nothing");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
