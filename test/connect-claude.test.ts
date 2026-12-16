// Task P1-102: GET /api/connect-claude shows the plan and writes nothing. Always a fake user home.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { writeSettings, planInstall, defaultSensorPaths } from "../src/adapters/claude-code/setup.ts";
import { buildConnectPlan, plannedText, planId, connectFile } from "../src/server/connect-claude.ts";
import { connectClaudeRoute } from "../src/server/connect-claude.ts";
import { startServer } from "../src/server/http.ts";

function fakeHome(): { home: string; file: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-connect-claude-"));
  mkdirSync(path.join(home, ".claude"));
  return { home, file: path.join(home, ".claude", "settings.json") };
}
const envOf = (home: string) => ({ env: {}, home, platform: process.platform });

function call(port: number, method: string, p: string): Promise<{ status: number; text: string }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("plan: the file comes from the fake home, a missing file plans every change, nothing is written", () => {
  const { home, file } = fakeHome();
  assert.equal(connectFile({ env: envOf(home) }), file);
  const plan = buildConnectPlan({ env: envOf(home) });
  assert.equal(plan.state, "plan");
  assert.ok(plan.state === "plan" && plan.changes.length > 0 && !plan.exists);
  assert.match(plan.state === "plan" ? plan.planId : "", /^[0-9a-f]{64}$/);
  assert.equal(existsSync(file), false);
  assert.deepEqual(readdirSync(path.dirname(file)), []);
});

test("plan id: stable for the same file, changes when the file changes, equals the hash of current and planned text", () => {
  const { file } = fakeHome();
  writeFileSync(file, JSON.stringify({ theme: "dark" }));
  const a = buildConnectPlan({ file });
  const b = buildConnectPlan({ file });
  assert.equal(a.state === "plan" && a.planId, b.state === "plan" && b.planId);
  const next = planInstall({ theme: "dark" }, defaultSensorPaths()).next;
  assert.equal(a.state === "plan" && a.planId, planId(JSON.stringify({ theme: "dark" }), plannedText(next)));
  writeFileSync(file, JSON.stringify({ theme: "light" }));
  const c = buildConnectPlan({ file });
  assert.notEqual(c.state === "plan" && c.planId, a.state === "plan" && a.planId);
  assert.equal(readFileSync(file, "utf8"), JSON.stringify({ theme: "light" }), "the file is untouched");
});

test("plan: once written, the answer is connected with no changes", () => {
  const { file } = fakeHome();
  writeSettings(file, planInstall({}, defaultSensorPaths()).next);
  const plan = buildConnectPlan({ file });
  assert.equal(plan.state, "connected");
  assert.deepEqual(plan.state === "connected" && plan.changes, []);
});

test("plan: invalid JSON, a non-object and an unreadable file give a clear answer, not a crash", () => {
  const { home, file } = fakeHome();
  writeFileSync(file, "{ not json");
  const bad = buildConnectPlan({ env: envOf(home) });
  assert.equal(bad.state, "unreadable");
  assert.match(bad.state === "unreadable" ? bad.reason : "", /not valid JSON.*left alone/);
  writeFileSync(file, "[1,2]");
  assert.equal(buildConnectPlan({ file }).state, "unreadable");
  writeFileSync(file, "null");
  assert.equal(buildConnectPlan({ file }).state, "unreadable");
  const dir = path.join(home, "dir-as-file");
  mkdirSync(dir);
  assert.equal(buildConnectPlan({ file: dir }).state, "unreadable");
  writeFileSync(file, JSON.stringify({ hooks: "oops" }));
  assert.ok(["plan", "unreadable"].includes(buildConnectPlan({ file }).state), "an odd shape never throws");
  assert.equal(readFileSync(file, "utf8"), JSON.stringify({ hooks: "oops" }));
});

test("route: GET answers the plan, other methods are refused", async () => {
  const { home, file } = fakeHome();
  const s = await startServer({ home, port: 0, token: "tok", routes: [connectClaudeRoute({ env: envOf(home) })] });
  try {
    const ok = await call(s.port, "GET", "/api/connect-claude");
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(ok.text).state, "plan");
    assert.equal((await call(s.port, "POST", "/api/connect-claude")).status, 405);
    assert.equal(existsSync(file), false);
  } finally {
    await s.close();
  }
});

test("the phone listener is never given this route", () => {
  const src = readFileSync(new URL("../src/server/serve.ts", import.meta.url), "utf8");
  const phones = src.split("\n").find((l) => l.includes("new PhoneControl("));
  assert.ok(phones !== undefined && !phones.includes("connectClaude"));
});
