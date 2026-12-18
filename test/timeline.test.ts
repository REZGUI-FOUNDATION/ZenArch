import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { AuditLog } from "../src/core/audit.ts";
import { startDelegation } from "../src/core/delegations.ts";
import { Journal } from "../src/core/journal.ts";
import { writeReceipt } from "../src/core/receipts.ts";
import { createTask, moveTask } from "../src/core/tasks.ts";
import { readTimeline } from "../src/core/timeline-read.ts";
import type { Timeline } from "../src/core/timeline.ts";
import { MAX_ENTRIES } from "../src/core/timeline.ts";
import { startServer } from "../src/server/http.ts";
import { timelineRoute } from "../src/server/timeline-route.ts";
import { buildEvent, record } from "../src/sensors/observe.mjs";

// Built at run time so no secret-looking literal is committed (same as the observe and redaction tests).
const fakeKey = "sk-" + "ant-" + "a1B2c3D4e5".repeat(5);
const ghKey = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
const homes: string[] = [];
const tempHome = () => { const h = mkdtempSync(path.join(tmpdir(), "zen-timeline-")); homes.push(h); return h; };
after(() => { for (const h of homes) rmSync(h, { recursive: true, force: true }); });

const T0 = new Date("2026-12-17T10:00:00.000Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const human = { kind: "human" } as const;

function hook(home: string, s: number, name: string, extra: Record<string, unknown>): void {
  const text = JSON.stringify({ session_id: "s-one", cwd: "/work/app", hook_event_name: name, ...extra });
  record(home, buildEvent(text, false), at(s));
}

function seed(home: string): string {
  hook(home, 0, "SessionStart", {});
  hook(home, 5, "UserPromptSubmit", { prompt: `fix the login, my key is ${fakeKey}` });
  hook(home, 10, "PostToolUse", { tool_name: "Edit", tool_input: { file_path: "/work/app/src/login.ts", new_string: ghKey } });
  hook(home, 20, "PostToolUse", { tool_name: "Bash", tool_input: { command: `curl -H 'Authorization: Bearer ${fakeKey}' https://x.test` } });
  hook(home, 30, "PostToolUseFailure", { tool_name: "Bash", tool_input: { command: "npm test" } });
  hook(home, 40, "PermissionRequest", { tool_name: "Write", tool_input: { file_path: "/work/app/a.txt", content: ghKey } });
  hook(home, 50, "PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  hook(home, 60, "Stop", {});
  // A record that did not pass through the hook: the timeline must still redact it.
  new Journal(home).append("hook.post-tool-use", { session_id: "s-one", tool_name: "Bash", tool_input: { command: `echo ${fakeKey} ${ghKey}` } }, { source: "claude-code", at: at(70) });
  // Another session must not leak in.
  new Journal(home).append("hook.user-prompt-submit", { session_id: "s-two", prompt: "other session" }, { source: "claude-code", at: at(15) });
  const task = createTask(home, human, { title: `Fix login ${fakeKey}` }, {}, at(-5));
  startDelegation(home, human, { task: task.id, lead: "session:s-one", via: "channel" }, at(1));
  const audit = new AuditLog(home);
  audit.append({ actor: "board", action: "decision.answer", target: "d-1", detail: { behavior: "allow", tool: "Write", session: "s-one" } }, { at: at(45) });
  audit.append({ actor: "board", action: "decision.answer", target: "d-2", detail: { behavior: "deny", tool: "Bash", session: "s-two" } }, { at: at(46) });
  audit.append({ actor: "zenarch", action: "policy.refused", target: task.id, detail: { reason: "x" } }, { at: at(47) });
  moveTask(home, human, task.id, "doing", at(2));
  writeReceipt(home, { task: task.id, action: "task.report", askedBy: { kind: "agent", id: "s-one" }, ran: { kind: "task.report", target: task.id }, proof: { files: [], commands: [] }, effect: "1 file changed", undo: "none" }, at(65));
  return task.id;
}

describe("replay timeline", () => {
  test("a session: ordered, kinds, nothing from another session, no secret anywhere", () => {
    const home = tempHome();
    seed(home);
    const tl = readTimeline(home, { session: "s-one" }, at(100));
    assert.ok(tl !== undefined);
    const times = tl.entries.map((e) => e.at);
    assert.deepEqual(times, [...times].sort());
    const kinds = new Set(tl.entries.map((e) => e.kind));
    for (const k of ["request", "tool", "decision", "file", "receipt"]) assert.ok(kinds.has(k as never), `kind ${k}`);
    const text = JSON.stringify(tl);
    for (const bad of [fakeKey, ghKey, "a1B2c3D4e5", "other session"]) assert.equal(text.includes(bad), false, `leaked ${bad}`);
    assert.equal(tl.entries.filter((e) => e.what === "allowed").length, 1);
    assert.equal(tl.entries.filter((e) => e.what === "denied").length, 0, "the other session's answer stays out");
    assert.equal(tl.entries.find((e) => e.kind === "file")?.text, "src/login.ts");
    assert.equal(tl.entries.some((e) => e.what === "tool-failed" && e.ok === false), true);
    assert.equal(tl.entries.some((e) => e.text === "Bash: ls"), false, "pre-tool-use repeats the post event");
  });

  test("a task: its request, hand-off, policy line, receipt and the session's work", () => {
    const home = tempHome();
    const id = seed(home);
    const tl = readTimeline(home, { task: id }, at(100));
    assert.ok(tl !== undefined);
    const whats = tl.entries.map((e) => e.what);
    for (const w of ["task-created", "handed", "file", "report", "policy.refused"]) assert.ok(whats.includes(w), `what ${w}`);
    assert.equal(tl.entries[0]!.what, "task-created");
    assert.equal(JSON.stringify(tl).includes(fakeKey), false);
    assert.equal(JSON.stringify(tl).includes("a1B2c3D4e5"), false);
  });

  test("unknown subjects give undefined; the cap keeps the newest entries", () => {
    const home = tempHome();
    assert.equal(readTimeline(home, { session: "nope" }), undefined);
    assert.equal(readTimeline(home, { task: "t-00000000" }), undefined);
    for (let i = 0; i < MAX_ENTRIES + 20; i++) hook(home, i, "PostToolUse", { tool_name: "Read", tool_input: { file_path: `/f${i}` } });
    const tl = readTimeline(home, { session: "s-one" }, at(2000)) as Timeline;
    assert.equal(tl.entries.length, MAX_ENTRIES);
    assert.equal(tl.total, MAX_ENTRIES + 20);
    assert.equal(tl.capped, true);
  });

  test("GET /api/timeline: checked input, 404, and no secret in the body", async () => {
    const home = tempHome();
    const id = seed(home);
    const s = await startServer({ home, port: 0, token: "tok", routes: [timelineRoute(home, () => at(100))] });
    const get = (q: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.port, path: `/api/timeline${q}`, headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok" } }, (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
      });
      req.on("error", reject);
      req.end();
    });
    try {
      const ok = await get("?session=s-one");
      assert.equal(ok.status, 200);
      assert.equal(ok.body.includes(fakeKey) || ok.body.includes(ghKey), false);
      assert.equal(JSON.parse((await get(`?task=${id}`)).body).entries.length > 3, true);
      assert.equal((await get("")).status, 400);
      assert.equal((await get("?session=a&task=t-00000000")).status, 400);
      assert.equal((await get("?session=../x")).status, 400);
      assert.equal((await get("?task=nope")).status, 400);
      assert.equal((await get("?session=ghost")).status, 404);
    } finally {
      await s.close();
    }
  });
});
