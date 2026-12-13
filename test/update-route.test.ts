import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { auditView } from "../src/server/audit-route.ts";
import { readUpdateConfig, writeUpdateConfig } from "../src/core/update.ts";
import { startServer } from "../src/server/http.ts";
import type { Activity } from "../src/server/http.ts";
import { createUpdateChecker, IDLE_BEFORE_INSTALL_MS, shouldInstallNow } from "../src/server/update-checker.ts";
import { updateDisabledRoute, updateRoute } from "../src/server/update-route.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-13T12:00:00Z");

test("shouldInstallNow: only auto, with an update, no write in flight, idle for 30 s", () => {
  const base = { mode: "auto" as const, updateAvailable: true, inFlight: 0, idleMs: IDLE_BEFORE_INSTALL_MS };
  assert.equal(shouldInstallNow(base), true);
  assert.equal(shouldInstallNow({ ...base, mode: "notify" }), false);
  assert.equal(shouldInstallNow({ ...base, mode: "off" }), false);
  assert.equal(shouldInstallNow({ ...base, updateAvailable: false }), false);
  assert.equal(shouldInstallNow({ ...base, inFlight: 1 }), false);
  assert.equal(shouldInstallNow({ ...base, idleMs: IDLE_BEFORE_INSTALL_MS - 1 }), false);
});

function tmp(): string {
  return mkdtempSync(path.join(tmpdir(), "zen-upd-"));
}
const fetchOf = (version: string, calls: { n: number }): typeof fetch =>
  (async () => {
    calls.n++;
    return new Response(JSON.stringify({ version }), { status: 200 });
  }) as typeof fetch;

test("checkIfDue: never fetches when off, fetches when due, then at most once in 24 h", async () => {
  const home = tmp();
  try {
    const calls = { n: 0 };
    let t = NOW;
    const c = createUpdateChecker({ home, current: "0.1.0", fetch: fetchOf("0.2.0", calls), now: () => t });
    await c.checkIfDue();
    assert.equal(calls.n, 0, "off: no request");
    writeUpdateConfig(home, { mode: "notify" });
    await c.checkIfDue();
    assert.equal(calls.n, 1);
    assert.equal(readUpdateConfig(home).latest, "0.2.0");
    t += DAY - 1000;
    await c.checkIfDue();
    assert.equal(calls.n, 1, "under 24 h: no request");
    t += 2000;
    await c.checkIfDue();
    assert.equal(calls.n, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a failed fetch keeps the old state and does not throw", async () => {
  const home = tmp();
  try {
    writeUpdateConfig(home, { mode: "notify" });
    const c = createUpdateChecker({ home, current: "0.1.0", fetch: (async () => { throw new Error("offline"); }) as typeof fetch });
    await c.checkIfDue();
    assert.equal(readUpdateConfig(home).lastCheck, undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("autoTick installs only when idle, logs the rollback, then restarts", async () => {
  const home = tmp();
  try {
    writeUpdateConfig(home, { mode: "auto", latest: "0.2.0", lastCheck: new Date(NOW).toISOString() });
    const activity: Activity = { inFlight: 1, lastEnd: 0 };
    let installs = 0;
    let restarts = 0;
    let t = NOW;
    const c = createUpdateChecker({ home, current: "0.1.0", activity, now: () => t, install: async () => (installs++, 0), restart: () => restarts++ });
    assert.equal(await c.autoTick(), false, "write in flight");
    activity.inFlight = 0;
    activity.lastEnd = t - 1000;
    assert.equal(await c.autoTick(), false, "ended 1 s ago");
    t += IDLE_BEFORE_INSTALL_MS;
    assert.equal(await c.autoTick(), true);
    assert.equal([installs, restarts].join(), "1,1");
    assert.match(readFileSync(path.join(home, "update.log"), "utf8"), /0\.1\.0 -> 0\.2\.0; rollback: npm install -g zenarch@0\.1\.0/);
    writeUpdateConfig(home, { mode: "notify", latest: "0.2.0" });
    assert.equal(await c.autoTick(), false, "notify never installs");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

type Res = { status: number; body: string };
function call(port: number, method: string, p: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function withServer(installCode: number, fn: (h: { get: () => Promise<Res>; post: (p: string, b: unknown, extra?: Record<string, string>) => Promise<Res>; home: string; counts: { installs: number; restarts: number; fetches: { n: number } } }) => Promise<void>): Promise<void> {
  const home = tmp();
  const counts = { installs: 0, restarts: 0, fetches: { n: 0 } };
  const checker = createUpdateChecker({ home, current: "0.1.0", fetch: fetchOf("0.2.0", counts.fetches), install: async () => (counts.installs++, installCode) });
  const activity: Activity = { inFlight: 0, lastEnd: 0 };
  const s = await startServer({ home, port: 0, token: "tok", activity, routes: [updateRoute({ home, current: "0.1.0", checker, restart: () => counts.restarts++ })] });
  const get = (): Promise<Res> => call(s.port, "GET", "/api/update", { "x-zenarch-token": "tok" });
  const post = (p: string, b: unknown, extra: Record<string, string> = {}): Promise<Res> => {
    const headers: Record<string, string> = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json", ...extra };
    for (const k of Object.keys(headers)) if (headers[k] === "") delete headers[k];
    return call(s.port, "POST", p, headers, typeof b === "string" ? b : JSON.stringify(b));
  };
  try {
    await fn({ get, post, home, counts });
  } finally {
    checker.stop();
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
}

test("GET /api/update reports the state, default mode off", async () => {
  await withServer(0, async ({ get, home }) => {
    assert.deepEqual(JSON.parse((await get()).body), { current: "0.1.0", latest: null, mode: "off", lastCheck: null, updateAvailable: false });
    writeUpdateConfig(home, { mode: "notify", latest: "0.2.0", lastCheck: "2026-12-13T00:00:00.000Z" });
    const j = JSON.parse((await get()).body) as { updateAvailable: boolean; latest: string };
    assert.equal(j.updateAvailable, true);
    assert.equal(j.latest, "0.2.0");
  });
});

test("POST /api/update/mode: saves, audits, refuses bad input and cross-site writes", async () => {
  await withServer(0, async ({ post, get, home }) => {
    assert.equal((await post("/api/update/mode", { mode: "bogus" })).status, 400);
    assert.equal((await post("/api/update/mode", "{nope")).status, 400);
    assert.equal((await post("/api/update/mode", { mode: "off" }, { origin: "http://evil.example" })).status, 403);
    assert.equal((await post("/api/update/mode", { mode: "off" }, { origin: "" })).status, 403);
    assert.equal((await post("/api/update/mode", { mode: "off" }, { "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await post("/api/update/mode", { mode: "off" }, { "content-type": "text/plain" })).status, 415);
    assert.equal((await post("/api/update/mode", { mode: "off", pad: "x".repeat(2000) })).status, 413);
    assert.equal(readUpdateConfig(home).mode, "off");
    assert.equal((await post("/api/update/mode", { mode: "notify" })).status, 200);
    assert.equal(JSON.parse((await get()).body).mode, "notify");
    const entries = auditView(home).entries.filter((e) => e.action === "update.mode");
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0]?.detail, { from: "off", to: "notify" });
  });
});

test("POST /api/update/install: installs, audits, restarts; failure keeps running", async () => {
  await withServer(0, async ({ post, home, counts }) => {
    assert.equal((await post("/api/update/install", {})).status, 500, "no newer version known");
    writeUpdateConfig(home, { mode: "notify", latest: "0.2.0" });
    const r = await post("/api/update/install", {});
    assert.equal(r.status, 200);
    assert.deepEqual(JSON.parse(r.body), { ok: true, version: "0.2.0", restarting: true });
    assert.equal(counts.installs, 1);
    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.equal(counts.restarts, 1);
    assert.ok(auditView(home).entries.some((e) => e.action === "update.install"));
    assert.match(readFileSync(path.join(home, "update.log"), "utf8"), /rollback: npm install -g zenarch@0\.1\.0/);
  });
  await withServer(1, async ({ post, home, counts }) => {
    writeUpdateConfig(home, { mode: "notify", latest: "0.2.0" });
    const r = await post("/api/update/install", {});
    assert.equal(r.status, 500);
    assert.match(r.body, /npm exited with code 1/);
    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.equal(counts.restarts, 0);
  });
});

test("no request to the registry when the mode is off, even after a mode POST to off", async () => {
  await withServer(0, async ({ post, counts }) => {
    await post("/api/update/mode", { mode: "off" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(counts.fetches.n, 0);
  });
});

test("with updates off for the server (demo), GET /api/update says disabled, never 404", async () => {
  let status = 0;
  let body = "";
  const res = { writeHead: (s: number) => { status = s; return res; }, setHeader: () => res, end: (b?: string) => { body = String(b ?? ""); } };
  const route = updateDisabledRoute();
  const handled = await route({ method: "GET" } as never, res as never, new URL("http://127.0.0.1/api/update"));
  assert.equal(handled, true);
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(body), { disabled: true });
  assert.equal(await route({ method: "GET" } as never, res as never, new URL("http://127.0.0.1/api/other")), false);
});
