// "Start it" on a gateway that is installed but off (gateway-start-route.ts), and "Use the key from FreeLLMAPI" in the connect.
// Fake programs, fake ports and a fake APPDATA: nothing here starts a real app or reads the real database.
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { Server } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { readKey, readSettings } from "../src/core/local-model.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { gatewayStartRoute } from "../src/server/gateway-start-route.ts";
import { startServer } from "../src/server/http.ts";
import type { Place } from "../src/core/gateway-discovery.ts";
import type { InstallSign } from "../src/core/gateway-install.ts";

const cleanups: (() => Promise<void> | void)[] = [];
after(async () => { for (const c of cleanups) await c(); });
const temp = (): string => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-start-"));
  cleanups.push(() => rmSync(d, { recursive: true, force: true }));
  return d;
};
const KEY = ["freellmapi", "route", "KEY", "9876543210"].join("-");

/** A port that answers /v1/models as a gateway once `open()` is called (before that it refuses). */
async function gatewayPort(needsKey = false): Promise<{ port: number; open(): Promise<void>; hits: (string | undefined)[] }> {
  const probe = createServer();
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", () => r()));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((r) => probe.close(() => r()));
  let server: Server | undefined;
  const hits: (string | undefined)[] = [];
  cleanups.push(() => new Promise<void>((r) => { if (server === undefined) return r(); server.closeAllConnections(); server.close(() => r()); }));
  return {
    port, hits,
    open: async () => {
      server = createServer((q, res) => {
        hits.push(q.headers.authorization);
        if (needsKey && q.headers.authorization !== `Bearer ${KEY}`) return void res.writeHead(401).end();
        if (q.url?.endsWith("/chat/completions")) {
          res.writeHead(200, { "content-type": "text/event-stream" });
          return void res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hello from the fixture model." } }] })}\n\ndata: [DONE]\n\n`);
        }
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ id: "m1" }] }));
      });
      await new Promise<void>((r) => server!.listen(port, "127.0.0.1", () => r()));
    },
  };
}

const SIGNS: InstallSign[] = [{ kind: "omniroute", name: "OmniRoute", app: { base: "LOCALAPPDATA", parts: ["App", "app.exe"], source: "test" }, folder: { base: "APPDATA", parts: ["omniroute"], source: "test" } }];

function post(port: number, p: string, body: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers: { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}
const audit = (home: string): string => {
  const d = path.join(home, "audit");
  return existsSync(d) ? readdirSync(d).map((n) => readFileSync(path.join(d, n), "utf8")).join("") : "";
};

async function startRig(o: { start?: (file: string) => Promise<void>; waitMs?: number; installed?: boolean; place: Place }) {
  const home = temp();
  const local = temp();
  if (o.installed !== false) {
    mkdirSync(path.join(local, "App"), { recursive: true });
    writeFileSync(path.join(local, "App", "app.exe"), "not a program: the fake start never runs it");
  }
  const s = await startServer({ home, port: 0, token: "tok", routes: [gatewayStartRoute(home, { env: { LOCALAPPDATA: local, APPDATA: temp() }, signs: SIGNS, places: [o.place], start: o.start ?? (async () => undefined), waitMs: o.waitMs ?? 3000, stepMs: 20 })] });
  cleanups.push(() => s.close());
  return { home, local, port: s.port };
}

test("Start it: the audit sees app.start, the program starts once, and the route waits for the port", async () => {
  const g = await gatewayPort();
  const started: string[] = [];
  const rig = await startRig({ place: { kind: "omniroute", name: "OmniRoute", port: g.port }, start: async (file) => { started.push(file); setTimeout(() => void g.open(), 150); } });
  const r = await post(rig.port, "/api/gateways/start", { kind: "omniroute" });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(JSON.parse(r.text), { up: true, started: true });
  assert.deepEqual(started, [path.join(rig.local, "App", "app.exe")]);
  const a = audit(rig.home);
  assert.ok(a.includes("action.allow") && a.includes("app.start") && a.includes("omniroute"));
  assert.ok(!a.includes(rig.local) && !a.includes("app.exe"), "no path in the audit");
  // A gateway that answers already is not started a second time.
  const again = await post(rig.port, "/api/gateways/start", { kind: "omniroute" });
  assert.deepEqual(JSON.parse(again.text), { up: true, started: false });
  assert.equal(started.length, 1);
});

test("Start it: a kind ZenArch cannot start, a missing app, a start that fails, and a port that never opens", async () => {
  const g = await gatewayPort();
  const rig = await startRig({ place: { kind: "omniroute", name: "OmniRoute", port: g.port }, waitMs: 150 });
  for (const kind of ["ollama", "../x", 5, undefined]) assert.equal((await post(rig.port, "/api/gateways/start", { kind })).status, 400, String(kind));
  assert.equal((await post(rig.port, "/api/gateways/start", { kind: "omniroute" })).text, JSON.stringify({ up: false, started: true }), "started, still not answering");
  const none = await startRig({ place: { kind: "omniroute", name: "OmniRoute", port: g.port }, installed: false });
  assert.equal((await post(none.port, "/api/gateways/start", { kind: "omniroute" })).status, 502);
  const bad = await startRig({ place: { kind: "omniroute", name: "OmniRoute", port: g.port }, start: async () => { throw new Error("EACCES secret-path"); } });
  const out = await post(bad.port, "/api/gateways/start", { kind: "omniroute" });
  assert.equal(out.status, 502);
  assert.deepEqual(JSON.parse(out.text), { error: "the app could not be started", code: "ZEN-CONN-05" });
  assert.ok(!out.text.includes("secret-path"));
  assert.ok(audit(bad.home).includes("action.fail"));
});

test("Use the key from FreeLLMAPI: the server reads it, the connect tests and saves it, and it appears nowhere", async () => {
  const g = await gatewayPort(true);
  await g.open();
  const roaming = temp();
  const file = path.join(roaming, "FreeLLMAPI", "freeapi.db");
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("unified_api_key", KEY);
  db.close();
  const was = process.env["APPDATA"];
  process.env["APPDATA"] = roaming;
  cleanups.push(() => { if (was === undefined) delete process.env["APPDATA"]; else process.env["APPDATA"] = was; });
  const home = temp();
  const place: Place = { kind: "freellmapi", name: "FreeLLMAPI", port: g.port };
  const parts = async () => [];
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, { places: [place] }, { parts, claudeConnected: () => false, helloFirstMs: 3000 })] });
  cleanups.push(() => s.close());
  const bothKeys = await post(s.port, "/api/assistant/connect", { kind: "freellmapi", port: g.port, key: "typed-key-123456", keyFrom: "freellmapi" });
  assert.equal(bothKeys.status, 400);
  const other = await post(s.port, "/api/assistant/connect", { kind: "freellmapi", port: g.port, keyFrom: "omniroute" });
  assert.equal(other.status, 400);
  const elsewhere = await post(s.port, "/api/assistant/connect", { endpoint: "http://127.0.0.1:1/v1", keyFrom: "freellmapi" });
  assert.equal(elsewhere.status, 400, "the key never goes to an address that is not that app's place");
  assert.equal(g.hits.length, 0);
  const r = await post(s.port, "/api/assistant/connect", { kind: "freellmapi", port: g.port, keyFrom: "freellmapi", lang: "en" });
  assert.equal(r.status, 200);
  const lines = r.text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as Record<string, unknown>);
  assert.equal(lines.at(-1)!["done"], true, r.text);
  assert.equal(readKey(home, readSettings(home).active), KEY, "saved the way a pasted key is saved");
  assert.ok(!r.text.includes(KEY), "not in the stream");
  assert.ok(!audit(home).includes(KEY), "not in the audit");
  assert.ok(audit(home).includes('"keyFrom":"freellmapi"'));
  assert.ok(g.hits.includes(`Bearer ${KEY}`));
});

test("Use the key from FreeLLMAPI: a damaged file gives ZEN-CONN-06 and nothing is saved", async () => {
  const g = await gatewayPort(true);
  await g.open();
  const roaming = temp();
  const file = path.join(roaming, "FreeLLMAPI", "freeapi.db");
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE settings (key TEXT, value TEXT, more TEXT)");
  db.close();
  process.env["APPDATA"] = roaming;
  const home = temp();
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, { places: [{ kind: "freellmapi", name: "FreeLLMAPI", port: g.port }] }, { parts: async () => [], claudeConnected: () => false })] });
  cleanups.push(() => s.close());
  const r = await post(s.port, "/api/assistant/connect", { kind: "freellmapi", port: g.port, keyFrom: "freellmapi" });
  assert.equal(r.status, 409);
  assert.deepEqual(JSON.parse(r.text), { error: "the key could not be taken from the app", code: "ZEN-CONN-06", why: "schema" });
  assert.equal(g.hits.length, 0, "the gateway was not asked");
});
