import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { Server } from "node:http";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { gatewayAskRoute } from "../src/server/gateway-ask-route.ts";
import { startServer } from "../src/server/http.ts";

const KEY = ["fake", "ask", "gateway", "secret"].join("-");
const PROMPT = "PROMPT-TEXT-never-in-audit";
const ANSWER = "ANSWER-TEXT-never-in-audit";

/** A loopback gateway: one non-stream completion that returns ANSWER, and remembers what it was sent. */
async function gateway(status = 200): Promise<{ url: string; seen: { auth?: string; body: string }[]; close(): Promise<void> }> {
  const seen: { auth?: string; body: string }[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ ...(req.headers.authorization === undefined ? {} : { auth: req.headers.authorization }), body });
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: ANSWER } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, seen, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

function post(port: number, p: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

test("gateway ask: an untrusted draft with the warning, the key to its own gateway, audit without text", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ask-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home), gatewayAskRoute(home)] });
  const g = await gateway();
  try {
    const id = (await post(s.port, "/api/assistant/gateways", { name: "Main", endpoint: g.url, key: KEY })).json["id"] as string;
    const r = await post(s.port, "/api/gateways/ask", { gatewayId: id, model: "m1", prompt: PROMPT, system: "be short" });
    assert.equal(r.status, 200);
    assert.equal(r.json["draft"], true);
    assert.equal(r.json["gatewayId"], id);
    assert.equal(r.json["gatewayName"], "Main");
    assert.equal(r.json["model"], "m1");
    assert.equal(r.json["text"], ANSWER);
    assert.match(r.json["warning"] as string, /^Untrusted draft from a gateway model \(m1\)\..*not the lead\.$/);
    assert.equal(g.seen[0]?.auth, `Bearer ${KEY}`);
    assert.match(g.seen[0]?.body ?? "", /be short/);

    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.match(audit, /gateway\.ask/);
    assert.match(audit, new RegExp(`"promptLength":${PROMPT.length}`));
    assert.match(audit, new RegExp(`"answerLength":${ANSWER.length}`));
    assert.doesNotMatch(audit, /PROMPT-TEXT|ANSWER-TEXT|be short/);
    assert.doesNotMatch(audit, new RegExp(KEY));
  } finally {
    await g.close();
    await s.close();
  }
});

test("gateway ask: refuses an unknown gateway, an empty or long prompt and a missing model; a refused key is a code", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ask-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home), gatewayAskRoute(home)] });
  const g = await gateway(401);
  try {
    const id = (await post(s.port, "/api/assistant/gateways", { name: "Main", endpoint: g.url })).json["id"] as string;
    assert.equal((await post(s.port, "/api/gateways/ask", { gatewayId: "nope", model: "m1", prompt: "hi" })).status, 404);
    assert.equal((await post(s.port, "/api/gateways/ask", { gatewayId: id, model: "m1", prompt: "  " })).status, 400);
    assert.equal((await post(s.port, "/api/gateways/ask", { gatewayId: id, model: "m1", prompt: "x".repeat(20_001) })).status, 400);
    assert.equal((await post(s.port, "/api/gateways/ask", { gatewayId: id, model: "", prompt: "hi" })).status, 400);
    assert.equal((await post(s.port, "/api/gateways/ask", { gatewayId: id, model: "m1", prompt: "hi", system: "x".repeat(4_001) })).status, 400);
    assert.equal(g.seen.length, 0, "a refused request never reaches the gateway");
    const r = await post(s.port, "/api/gateways/ask", { gatewayId: id, model: "m1", prompt: "hi" });
    assert.equal(r.json["ok"], false);
    assert.equal(r.json["code"], "key-refused");
  } finally {
    await g.close();
    await s.close();
  }
});
