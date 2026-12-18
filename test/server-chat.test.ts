import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/core/audit.ts";
import { appendOutbox, MAX_TEXT, writeLink } from "../src/core/chat.ts";
import { startServer } from "../src/server/http.ts";
import { auditView } from "../src/server/audit-route.ts";
import { chatRoute } from "../src/server/chat-route.ts";
import { currentSitrep } from "../src/server/source.ts";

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

async function withServer(fn: (port: number, home: string, post: (b: unknown, extra?: Record<string, string>) => Promise<Res>) => Promise<void>): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-chat-srv-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [chatRoute(home)] });
  const post = (b: unknown, extra: Record<string, string> = {}): Promise<Res> => {
    const headers: Record<string, string> = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json", ...extra };
    for (const k of Object.keys(headers)) if (headers[k] === "") delete headers[k];
    return call(s.port, "POST", "/api/chat", headers, typeof b === "string" ? b : JSON.stringify(b));
  };
  try {
    await fn(s.port, home, post);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
}

test("POST sends a message to a live chat and audits it without the text", () =>
  withServer(async (port, home, post) => {
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/w", startedAt: new Date().toISOString() });
    const r = await post({ session: "s1", text: "hello" });
    assert.equal(r.status, 201);
    const { message } = JSON.parse(r.body);
    assert.equal(message.dir, "in");
    assert.equal(message.text, "hello");
    const entries = auditView(home).entries;
    assert.deepEqual(entries.map((e) => e.action).sort(), ["chat.send", "contact.direct"]); // P1-077: the red link's signal
    const sent = entries.find((e) => e.action === "chat.send")!;
    assert.equal(sent.target, "s1");
    assert.deepEqual(sent.detail, { message: message.id, length: 5 });
    assert.ok(!JSON.stringify(entries).includes("hello"));
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 2 });
    assert.deepEqual(currentSitrep(home).contacts.map((c) => [c.target, c.via]), [["s:s1", "chat"]]);
    appendOutbox(home, "s1", message.id, "hi");
    const g = JSON.parse((await call(port, "GET", "/api/chat?session=s1", { "x-zenarch-token": "tok" })).body);
    assert.equal(g.live, true);
    assert.deepEqual(g.messages.map((m: { dir: string; text: string }) => [m.dir, m.text]), [["in", "hello"], ["out", "hi"]]);
    assert.deepEqual(JSON.parse((await call(port, "GET", "/api/chat", { "x-zenarch-token": "tok" })).body), { live: ["s1"], states: { s1: "starting" } });
    assert.equal((await call(port, "GET", "/api/chat?session=..%2Fx", { "x-zenarch-token": "tok" })).status, 400);
  }));

test("POST refusals", () =>
  withServer(async (port, home, post) => {
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/w", startedAt: new Date().toISOString() });
    const good = { session: "s1", text: "x" };
    assert.equal((await post(good, { origin: "" })).status, 403);
    assert.equal((await post(good, { origin: "http://evil.example" })).status, 403);
    assert.equal((await post(good, { "sec-fetch-site": "same-site" })).status, 403);
    assert.equal((await post(good, { "sec-fetch-site": "none" })).status, 403);
    assert.equal((await post(good, { "content-type": "text/plain" })).status, 415);
    assert.equal((await post(good, { "content-type": "" })).status, 415);
    assert.equal((await post("{not json")).status, 400);
    assert.equal((await post({ session: "../x", text: "x" })).status, 400);
    assert.equal((await post({ session: "s1", text: "" })).status, 400);
    assert.equal((await post({ session: "s1", text: 5 })).status, 400);
    assert.equal((await post({ session: "s1", text: "x".repeat(MAX_TEXT + 1) })).status, 400);
    assert.equal((await post({ session: "nobody", text: "x" })).status, 409);
    assert.equal((await post({ session: "s1", text: "x".repeat(20000) })).status, 413);
    assert.equal((await call(port, "POST", "/api/chat", { origin: `http://127.0.0.1:${port}`, "content-type": "application/json" }, "{}")).status, 401);
    assert.equal((await call(port, "POST", "/api/sitrep", { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}` }, "{}")).status, 405);
    assert.deepEqual(auditView(home).entries, []);
  }));

test("GET /api/chat carries the proven state of each live session; recheck sends one more hidden check (C)", async () => {
  await withServer(async (port, home) => {
    writeLink(home, { sessionId: "s-proof", pid: process.pid, cwd: "/w", startedAt: "2026-12-18T10:00:00.000Z" });
    const live = JSON.parse((await call(port, "GET", "/api/chat", { "x-zenarch-token": "tok" })).body) as { live: string[]; states: Record<string, string> };
    assert.deepEqual(live.live, ["s-proof"]);
    assert.equal(live.states["s-proof"], "starting");
    const headers = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
    const r = await call(port, "POST", "/api/chat/recheck", headers, JSON.stringify({ session: "s-proof" }));
    assert.equal(r.status, 200);
    assert.equal((JSON.parse(r.body) as { state: string }).state, "checking");
    const one = JSON.parse((await call(port, "GET", "/api/chat?session=s-proof", { "x-zenarch-token": "tok" })).body) as { state: string; messages: unknown[] };
    assert.equal(one.state, "checking");
    assert.equal(one.messages.length, 0);
    assert.equal((await call(port, "POST", "/api/chat/recheck", headers, JSON.stringify({ session: "nope" }))).status, 409);
  });
});
