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
import { halt } from "../src/core/halt.ts";
import { PairingCodes, pairPhone } from "../src/core/phones.ts";
import { PHONE_COOKIE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes } from "../src/server/serve.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";

function fakeHome(): { home: string; file: string } {
  const home = mkdtempSync(path.join(tmpdir(), "zen-connect-claude-"));
  mkdirSync(path.join(home, ".claude"));
  return { home, file: path.join(home, ".claude", "settings.json") };
}
const envOf = (home: string) => ({ env: {}, home, platform: process.platform });

function call(port: number, method: string, p: string, body?: unknown, extra: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", ...extra };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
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

test("plan: a token-like string in a broken file never appears in the answer", () => {
  const { file } = fakeHome();
  const secret = "sk-ant-SECRET-0123456789abcdef";
  writeFileSync(file, `{ "apiKey": "${secret}" oops }`);
  const plan = buildConnectPlan({ file });
  assert.equal(plan.state, "unreadable");
  assert.ok(!JSON.stringify(plan).includes(secret) && !JSON.stringify(plan).includes("apiKey"));
});

async function withRoute(fn: (port: number, home: string, file: string) => Promise<void>, setup?: (file: string) => void): Promise<void> {
  const { home, file } = fakeHome();
  const zen = mkdtempSync(path.join(tmpdir(), "zen-connect-home-"));
  setup?.(file);
  const s = await startServer({ home: zen, port: 0, token: "tok", routes: [connectClaudeRoute(zen, { env: envOf(home) })] });
  try {
    await fn(s.port, zen, file);
  } finally {
    await s.close();
  }
}
const idOf = async (port: number): Promise<string> => JSON.parse((await call(port, "GET", "/api/connect-claude")).text).planId;
const auditText = (zen: string): string => {
  const dir = path.join(zen, "audit");
  return existsSync(dir) ? readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("") : "";
};

test("route: GET shows the plan, writes nothing; the path is a write path", async () => {
  assert.ok(WRITE_PATHS.includes("/api/connect-claude"));
  await withRoute(async (port, _zen, file) => {
    const ok = await call(port, "GET", "/api/connect-claude");
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(ok.text).state, "plan");
    assert.equal((await call(port, "DELETE", "/api/connect-claude")).status, 405);
    assert.equal(existsSync(file), false);
  });
});

test("route: POST writes the plan shown, with a backup named by base name, audited with the changes and no path", async () => {
  await withRoute(async (port, zen, file) => {
    const id = await idOf(port);
    const before = readFileSync(file, "utf8");
    const out = await call(port, "POST", "/api/connect-claude", { plan: id });
    assert.equal(out.status, 200);
    const body = JSON.parse(out.text);
    assert.equal(body.written, true);
    assert.match(body.backup, /^settings\.json\.zenarch-backup-/);
    assert.ok(!body.backup.includes("/") && !body.backup.includes("\\"));
    assert.equal(readFileSync(path.join(path.dirname(file), body.backup), "utf8"), before, "the backup is the old file");
    assert.equal(readFileSync(file, "utf8"), plannedText(planInstall(JSON.parse(before), defaultSensorPaths()).next));
    const log = auditText(zen);
    assert.match(log, /"action":"claude\.connect"/);
    assert.match(log, /observer hook/);
    assert.ok(!log.includes(path.dirname(file).replace(/\\/g, "\\\\")) && !log.includes("theme"), "no path and no file content in the audit");
    assert.equal(JSON.parse((await call(port, "GET", "/api/connect-claude")).text).state, "connected");
    assert.equal((await call(port, "POST", "/api/connect-claude", { plan: id })).status, 409, "already connected writes nothing");
  }, (file) => writeFileSync(file, JSON.stringify({ theme: "dark" })));
});

test("route: a changed file gives 409 with the new plan and writes nothing", async () => {
  await withRoute(async (port, zen, file) => {
    const id = await idOf(port);
    writeFileSync(file, JSON.stringify({ theme: "light" }));
    const out = await call(port, "POST", "/api/connect-claude", { plan: id });
    assert.equal(out.status, 409);
    const body = JSON.parse(out.text);
    assert.equal(body.plan.state, "plan");
    assert.notEqual(body.plan.planId, id);
    assert.equal(readFileSync(file, "utf8"), JSON.stringify({ theme: "light" }));
    assert.deepEqual(readdirSync(path.dirname(file)), ["settings.json"], "no backup");
    assert.ok(!auditText(zen).includes(`"action":"claude.connect"`), "no claude.connect entry");
  }, (file) => writeFileSync(file, JSON.stringify({ theme: "dark" })));
});

test("route: an unreadable file is left alone with a 409 that says why", async () => {
  await withRoute(async (port, _zen, file) => {
    const out = await call(port, "POST", "/api/connect-claude", { plan: "a".repeat(64) });
    assert.equal(out.status, 409);
    assert.equal(JSON.parse(out.text).plan.state, "unreadable");
    assert.equal(readFileSync(file, "utf8"), "{ broken");
  }, (file) => writeFileSync(file, "{ broken"));
});

test("route: a bad body, another Origin, no token and no JSON write nothing", async () => {
  await withRoute(async (port, _zen, file) => {
    const id = await idOf(port);
    assert.equal((await call(port, "POST", "/api/connect-claude", { plan: "nope" })).status, 400);
    assert.equal((await call(port, "POST", "/api/connect-claude", { plan: id, path: "/x" })).status, 400);
    assert.equal((await call(port, "POST", "/api/connect-claude", { plan: id }, { origin: "http://evil.example" })).status, 403);
    assert.equal((await call(port, "POST", "/api/connect-claude", { plan: id }, { "x-zenarch-token": "wrong" })).status, 401);
    assert.equal((await call(port, "POST", "/api/connect-claude", { plan: id }, { "content-type": "text/plain" })).status, 415);
    assert.equal(existsSync(file), false);
  });
});

test("route: while ZenArch is halted nothing is written", async () => {
  await withRoute(async (port, zen, file) => {
    const id = await idOf(port);
    halt(zen, { kind: "human", id: "board" });
    const out = await call(port, "POST", "/api/connect-claude", { plan: id });
    assert.equal(out.status, 403);
    assert.equal(JSON.parse(out.text).rule, "halt");
    assert.equal(existsSync(file), false);
  });
});

test("route: when the audit log cannot take the line, nothing is written", async () => {
  await withRoute(async (port, zen, file) => {
    const id = await idOf(port);
    writeFileSync(path.join(zen, "audit"), "a file where the folder should be");
    const out = await call(port, "POST", "/api/connect-claude", { plan: id });
    assert.notEqual(out.status, 200);
    assert.equal(readFileSync(file, "utf8"), JSON.stringify({ theme: "dark" }));
    assert.deepEqual(readdirSync(path.dirname(file)), ["settings.json"]);
  }, (file) => writeFileSync(file, JSON.stringify({ theme: "dark" })));
});

test("the phone listener never reaches this route", async () => {
  const { home } = fakeHome();
  const zen = mkdtempSync(path.join(tmpdir(), "zen-connect-phone-"));
  const codes = new PairingCodes();
  const { token } = pairPhone(zen, codes, { code: codes.create(zen, { kind: "human" }).code, name: "p" });
  const ui = mkdtempSync(path.join(tmpdir(), "zen-connect-ui-"));
  const listener = await startPhoneListener({ home: zen, address: "192.168.1.20", port: 0, bind: "127.0.0.1", routes: phoneRoutes(zen, ui) });
  const host = phoneHost("192.168.1.20", listener.port);
  const headers = { host, cookie: `${PHONE_COOKIE}=${token}`, origin: `http://${host}`, "content-type": "application/json" };
  try {
    const get = await call(listener.port, "GET", "/api/connect-claude", undefined, headers);
    assert.ok(!get.text.includes('"state"'), "no plan for a phone");
    assert.equal((await call(listener.port, "POST", "/api/connect-claude", { plan: "a".repeat(64) }, headers)).status, 405);
  } finally {
    await listener.close();
  }
  void home;
});
