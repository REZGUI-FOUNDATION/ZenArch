// Acceptance (task P5-043, milestone M5-G): resume after a cut. The real `zenarch serve` runs as a child
// process; the board creates a task and a permission request waits; then the server is killed the hard way
// (no clean stop: server.json stays behind). A new server starts on the same data home and shows the same
// task, the same waiting request and the same session, and the audit chain still verifies.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { writeAcpPending } from "../src/adapters/acp/permission.ts";
import { AuditLog } from "../src/core/audit.ts";
import { buildEvent, record } from "../src/sensors/observe.mjs";

const TOKEN = "resume-test-token-0123456789abcdefghij";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function call(port: number, method: string, p: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": TOKEN };
  if (body !== undefined) Object.assign(headers, { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(out || "{}") as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function start(home: string): Promise<{ child: ChildProcess; port: number }> {
  const file = path.join(home, "server.json");
  const before = existsSync(file) ? readFileSync(file, "utf8") : "";
  const child = spawn(process.execPath, [path.resolve("src/cli/zenarch.ts"), "serve", "--port", "0", "--no-open", "--no-paperclip"], {
    env: { ...process.env, ZENARCH_HOME: home, ZENARCH_RESTART_TOKEN: TOKEN },
    stdio: "ignore",
  });
  const end = Date.now() + 20_000;
  while (Date.now() < end) {
    if (existsSync(file)) {
      const text = readFileSync(file, "utf8");
      if (text !== before) {
        const info = JSON.parse(text) as { pid: number; port: number };
        if (info.pid === child.pid) return { child, port: info.port };
      }
    }
    await sleep(100);
  }
  child.kill("SIGKILL");
  throw new Error("the server did not start");
}

const killHard = (child: ChildProcess) => new Promise<void>((resolve) => {
  child.once("exit", () => resolve());
  child.kill("SIGKILL");
});

describe("acceptance: resume after a cut (P5-043)", () => {
  it("a killed server leaves nothing half done; the next one shows the same task, request and session", { timeout: 60_000 }, async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-accept-resume-"));
    const first = await start(home);
    let taskId = "";
    try {
      const made = await call(first.port, "POST", "/api/tasks", { title: "Ship the footer", goal: "after a cut" });
      taskId = (made.body as { task: { id: string } }).task.id;
      assert.equal((await call(first.port, "POST", "/api/tasks/move", { id: taskId, status: "doing" })).status, 200);
      record(home, buildEvent(JSON.stringify({ hook_event_name: "SessionStart", session_id: "s-cut", cwd: "/work/site" }), false));
      writeAcpPending(home, { sessionId: "s-cut", toolCall: { title: "Run the tests" }, options: [] }, new Date(), 100_000);
    } finally {
      await killHard(first.child);
    }
    assert.ok(existsSync(path.join(home, "server.json")), "a hard kill leaves server.json behind");
    const second = await start(home);
    try {
      const tasks = (await call(second.port, "GET", "/api/tasks")).body as { tasks: { id: string; status: string }[] };
      assert.equal(tasks.tasks.find((t) => t.id === taskId)?.status, "doing");
      const waiting = (await call(second.port, "GET", "/api/decisions")).body as { pending: { tool_name: string }[] };
      assert.deepEqual(waiting.pending.map((d) => d.tool_name), ["Run the tests"]);
      const report = (await call(second.port, "GET", "/api/sitrep")).body as { sessions: { session: string }[] };
      assert.ok(report.sessions.some((s) => s.session === "s-cut"));
      assert.equal(new AuditLog(home).verify().ok, true);
    } finally {
      await killHard(second.child);
    }
  });
});
