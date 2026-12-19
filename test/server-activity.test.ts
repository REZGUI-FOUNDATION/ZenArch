import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Journal } from "../src/core/journal.ts";
import { activityView } from "../src/server/activity-route.ts";
import { startServer } from "../src/server/http.ts";
import { activityRoute } from "../src/server/activity-route.ts";

const SECRET = "sk-secret-do-not-leak";
const at = (s: string): { at: Date } => ({ at: new Date(s) });
const hook = (event: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  session_id: "abcdef123456",
  cwd: "/work/p1",
  ...extra,
  hook_event_name: event,
});

function withHome(fn: (home: string, journal: Journal) => void | Promise<void>): Promise<void> | void {
  const home = mkdtempSync(path.join(tmpdir(), "zen-activity-"));
  const done = (): void => rmSync(home, { recursive: true, force: true });
  try {
    const out = fn(home, new Journal(home));
    if (out instanceof Promise) return out.finally(done);
    done();
  } catch (e) {
    done();
    throw e;
  }
}

test("an empty home gives no items", () =>
  withHome((home) => {
    assert.deepEqual(activityView(home), { items: [] });
  }));

test("newest first across days, limit honoured, unknown events skipped", () =>
  withHome((home, j) => {
    const o = { source: "claude-code" };
    j.append("hook.session-start", hook("SessionStart"), { ...o, ...at("2026-12-12T10:00:00Z") });
    j.append("hook.pre-tool-use", hook("PreToolUse", { tool_name: "Bash" }), { ...o, ...at("2026-12-12T10:01:00Z") });
    j.append("hook.post-tool-use", hook("PostToolUse", { tool_name: "Bash" }), { ...o, ...at("2026-12-13T09:00:00Z") });
    j.append("hook.something-new", hook("Something"), { ...o, ...at("2026-12-13T09:30:00Z") });
    j.append("other.thing", { x: 1 }, at("2026-12-13T09:40:00Z"));
    j.append("hook.post-tool-use-failure", hook("PostToolUseFailure", { tool_name: "Bash" }), { ...o, ...at("2026-12-13T10:00:00Z") });
    assert.deepEqual(activityView(home).items.map((i) => i.kind), ["tool-failed", "tool", "session-start"]);
    const two = activityView(home, 2).items;
    assert.equal(two.length, 2);
    assert.deepEqual(two[0], { ts: "2026-12-13T10:00:00.000Z", kind: "tool-failed", session: "abcdef12", project: "p1", tool: "Bash" });
  }));

test("file changes name the file only; prompts and commands never leak", () =>
  withHome((home, j) => {
    const o = { source: "claude-code" };
    j.append("hook.user-prompt-submit", hook("UserPromptSubmit", { prompt: `use ${SECRET}` }), { ...o, ...at("2026-12-13T08:00:00Z") });
    j.append("hook.post-tool-use", hook("PostToolUse", { tool_name: "Bash", tool_input: { command: `curl -H ${SECRET}` }, tool_response: SECRET }), { ...o, ...at("2026-12-13T08:01:00Z") });
    j.append("hook.post-tool-use", hook("PostToolUse", { tool_name: "Edit", tool_input: { file_path: "C:\\work\\p1\\src\\a.ts", new_string: SECRET } }), { ...o, ...at("2026-12-13T08:02:00Z") });
    j.append("hook.permission-request", hook("PermissionRequest", { tool_name: "Bash", message: SECRET }), { ...o, ...at("2026-12-13T08:03:00Z") });
    j.append("hook.post-tool-use", hook("PostToolUse", { tool_name: `bad ${SECRET} name` }), { ...o, ...at("2026-12-13T08:04:00Z") });
    const { items } = activityView(home);
    assert.equal(items.length, 5);
    assert.ok(!JSON.stringify(items).includes(SECRET));
    assert.deepEqual(items.map((i) => i.kind), ["tool", "ask", "file-change", "tool", "prompt"]);
    assert.equal(items[2]!.file, "a.ts");
    assert.equal(items[2]!.tool, "Edit");
    assert.equal(items[0]!.tool, undefined);
  }));

test("the route needs the token like the other API routes", () =>
  withHome(async (home, j) => {
    j.append("hook.stop", hook("Stop"), { source: "claude-code" });
    const s = await startServer({ home, port: 0, token: "tok", routes: [activityRoute(home)] });
    try {
      const url = `http://127.0.0.1:${s.port}/api/activity`;
      assert.equal((await fetch(url)).status, 401);
      const ok = await fetch(url, { headers: { "x-zenarch-token": "tok" } });
      assert.equal(ok.status, 200);
      assert.equal(((await ok.json()) as { items: { kind: string }[] }).items[0]!.kind, "stop");
    } finally {
      await s.close();
    }
  }));

test("a session keeps the project it started in after a cd, also across days (audit 18/12/2026, item 5)", () =>
  withHome((home, j) => {
    const o = { source: "claude-code" };
    j.append("hook.user-prompt-submit", hook("UserPromptSubmit", { cwd: "/r/knowledge" }), { ...o, ...at("2026-12-17T10:00:00Z") });
    j.append("hook.post-tool-use", hook("PostToolUse", { cwd: "/r/20_WEBSITE", tool_name: "Bash" }), { ...o, ...at("2026-12-18T10:00:00Z") });
    j.append("hook.post-tool-use", hook("PostToolUse", { cwd: "/r/20_WEBSITE", tool_name: "Bash" }), { ...o, ...at("2026-12-18T10:01:00Z") });
    assert.deepEqual(activityView(home).items.map((i) => i.project), ["knowledge", "knowledge", "knowledge"]);
    // Only the newest day is read for one item: without the transcript folder the start is not known there.
    assert.deepEqual(activityView(home, 1).items.map((i) => i.project), ["20_WEBSITE"]);
    // The transcript folder names the start folder, so one event of the newest day is enough.
    j.append("hook.post-tool-use", hook("PostToolUse", { cwd: "/r/knowledge", transcript_path: "/u/.claude/projects/-r-knowledge/abcdef123456.jsonl", tool_name: "Bash" }), { ...o, ...at("2026-12-18T09:00:00Z") });
    assert.deepEqual(activityView(home, 1).items.map((i) => i.project), ["knowledge"]);
  }));
