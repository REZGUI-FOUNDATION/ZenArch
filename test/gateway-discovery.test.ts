import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { discoverGateways, KNOWN_PLACES } from "../src/core/gateway-discovery.ts";
import type { Place } from "../src/core/gateway-discovery.ts";
import { saveGateway } from "../src/core/local-model.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";

const KEY = ["fake", "discovery", "SECRET", "value"].join("-");

interface Seen { path: string; auth: string | undefined }
type Handler = (req: IncomingMessage, res: ServerResponse) => void;

async function fake(handler: Handler): Promise<{ port: number; seen: Seen[]; close(): Promise<void> }> {
  const seen: Seen[] = [];
  const server: Server = createServer((req, res) => {
    seen.push({ path: req.url ?? "", auth: req.headers.authorization });
    handler(req, res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return { port: (server.address() as AddressInfo).port, seen, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

const json = (status: number, body: unknown): Handler => (_q, res) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};
const list = (...ids: string[]): Handler => json(200, { data: ids.map((id) => ({ id })) });
/** A server that answers /v1/models with `models` and anything else (the root) with `root`. */
const withRoot = (models: Handler, root: string): Handler => (q, res) => {
  if (q.url?.endsWith("/models")) return models(q, res);
  res.writeHead(200, { "content-type": "text/plain" });
  res.end(root);
};

async function freePort(): Promise<number> {
  const s = await fake(() => undefined);
  const { port } = s;
  await s.close();
  return port;
}

const place = (kind: string, port: number, sign?: Place["sign"]): Place => ({ kind, name: kind, port, ...(sign === undefined ? {} : { sign }) });
const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-disc-"));

test("discovery: the fixed table is the five known places, all on 127.0.0.1", () => {
  assert.deepEqual(KNOWN_PLACES.map((p) => [p.kind, p.port]), [["freellmapi", 31415], ["freellmapi", 3001], ["omniroute", 20128], ["ollama", 11434], ["lmstudio", 1234]]);
});

test("discovery: ready, needs-key, error codes and absent, all at once", async () => {
  const home = tmp();
  const ready = await fake(list("a", "b", "b"));
  const k401 = await fake(json(401, { error: "no" }));
  const k403 = await fake(json(403, {}));
  const empty = await fake(list());
  const html = await fake((_q, res) => res.end("<html>"));
  const notFound = await fake(json(404, {}));
  const redirect = await fake((_q, res) => { res.writeHead(302, { location: "http://127.0.0.1:1/x" }); res.end(); });
  const slow = await fake(() => undefined); // never answers
  const closed = await freePort();
  try {
    const places = [place("p1", ready.port), place("p2", k401.port), place("p3", k403.port), place("p4", empty.port), place("p5", html.port), place("p6", notFound.port), place("p7", redirect.port), place("p8", slow.port), place("p9", closed)];
    const rows = await discoverGateways(home, { places, timeoutMs: 3000 });
    assert.deepEqual(rows.map((r) => [r.kind, r.state, r.models, r.code]), [
      ["p1", "ready", 2, undefined],
      ["p2", "needs-key", undefined, undefined],
      ["p3", "needs-key", undefined, undefined],
      ["p4", "error", undefined, "no-model"],
      ["p5", "error", undefined, "bad-answer"],
      ["p6", "error", undefined, "http-404"],
      ["p7", "error", undefined, "redirect"],
      ["p8", "error", undefined, "slow"],
      ["p9", "absent", undefined, undefined],
    ]);
    assert.equal(rows[0]!.endpoint, `http://127.0.0.1:${ready.port}/v1`);
    assert.equal(rows[0]!.port, ready.port);
    assert.equal(rows[0]!.confirmed, false, "no sign defined, so not confirmed");
    assert.ok(rows.every((r) => r.gatewayId === undefined));
  } finally {
    for (const s of [ready, k401, k403, empty, html, notFound, redirect, slow]) await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("discovery: the kind is confirmed only by the exact second sign", async () => {
  const home = tmp();
  const ok = await fake(withRoot(list("m"), "Ollama is running"));
  const near = await fake(withRoot(list("m"), "Ollama is running\n"));
  const other = await fake(withRoot(list("m"), "something else"));
  const needsKey = await fake(withRoot(json(401, {}), "Ollama is running"));
  const absent = await freePort();
  const sign = (b: string): boolean => b === "Ollama is running";
  try {
    const rows = await discoverGateways(home, { places: [place("ollama", ok.port, sign), place("ollama", near.port, sign), place("ollama", other.port, sign), place("ollama", needsKey.port, sign), place("ollama", absent, sign)] });
    assert.deepEqual(rows.map((r) => [r.state, r.confirmed]), [["ready", true], ["ready", false], ["ready", false], ["needs-key", true], ["absent", false]]);
    // the real table: a title that starts with the product name confirms, anything else does not
    const freellm = KNOWN_PLACES.find((p) => p.port === 31415)!;
    assert.equal(freellm.sign!("<head><title>FreeLLMAPI · Unified LLM Router</title>"), true);
    assert.equal(freellm.sign!("<title>My app</title>"), false);
    assert.equal(KNOWN_PLACES.find((p) => p.port === 20128)!.sign, undefined, "no trusted sign for OmniRoute");
  } finally {
    for (const s of [ok, near, other, needsKey]) await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("discovery: a saved gateway on a known place is one row; its key goes only to its own endpoint", async () => {
  const home = tmp();
  const a = await fake(withRoot((q, res) => (q.headers.authorization === `Bearer ${KEY}` ? list("m")(q, res) : json(401, {})(q, res)), "Ollama is running"));
  const b = await fake(list("m")); // a discovered place that is not saved
  try {
    const id = saveGateway(home, { name: "Mine", endpoint: `http://127.0.0.1:${a.port}/v1`, key: KEY });
    const rows = await discoverGateways(home, { places: [place("ollama", a.port, (t) => t === "Ollama is running"), place("other", b.port)] });
    assert.equal(rows.length, 2, "the saved gateway and the place are one row");
    assert.deepEqual([rows[0]!.gatewayId, rows[0]!.name, rows[0]!.state, rows[0]!.confirmed], [id, "Mine", "ready", true]);
    assert.equal(rows[1]!.gatewayId, undefined);
    // The two GETs run at the same time (P6-163), so their order is free; the sign probe still has no key.
    assert.deepEqual(a.seen.map((s) => [s.path, s.auth]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))), [["/", undefined], ["/v1/models", `Bearer ${KEY}`]], "the sign probe has no key");
    assert.deepEqual(b.seen.map((s) => s.auth), [undefined], "a discovered place never gets a key");
  } finally {
    await a.close();
    await b.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("discovery: a saved gateway on a known port with another path gets the key only at its own path", async () => {
  const home = tmp();
  const s = await fake((q, res) => (q.url === "/proxy/v1/models" && q.headers.authorization === `Bearer ${KEY}` ? list("m")(q, res) : json(401, {})(q, res)));
  try {
    const id = saveGateway(home, { name: "Behind a path", endpoint: `http://127.0.0.1:${s.port}/proxy/v1`, key: KEY });
    const rows = await discoverGateways(home, { places: [place("lmstudio", s.port)] });
    assert.equal(rows.length, 2, "a different endpoint is its own row");
    assert.deepEqual([rows[0]!.endpoint, rows[0]!.gatewayId, rows[0]!.state], [`http://127.0.0.1:${s.port}/v1`, undefined, "needs-key"]);
    assert.deepEqual([rows[1]!.endpoint, rows[1]!.gatewayId, rows[1]!.state, rows[1]!.kind], [`http://127.0.0.1:${s.port}/proxy/v1`, id, "ready", "lmstudio"]);
    for (const seen of s.seen) assert.equal(seen.auth === `Bearer ${KEY}`, seen.path === "/proxy/v1/models", `key only for the saved path: ${seen.path}`);
    assert.equal(s.seen.filter((x) => x.auth !== undefined).length, 1);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("discovery: a gateway key of one saved gateway never reaches another saved gateway", async () => {
  const home = tmp();
  const one = await fake(list("m"));
  const two = await fake(list("m"));
  try {
    saveGateway(home, { name: "One", endpoint: `http://127.0.0.1:${one.port}/v1`, key: KEY });
    saveGateway(home, { name: "Two", endpoint: `http://127.0.0.1:${two.port}/v1` });
    await discoverGateways(home, { places: [] });
    assert.deepEqual(one.seen.map((s) => s.auth), [`Bearer ${KEY}`]);
    assert.deepEqual(two.seen.map((s) => s.auth), [undefined]);
  } finally {
    await one.close();
    await two.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("route: POST /api/assistant/detect answers the rows; same-origin only; no key in the answer", async () => {
  const home = tmp();
  const g = await fake(list("a"));
  const closed = await freePort();
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, { places: [place("lmstudio", g.port), place("ollama", closed)] })] });
  const send = (origin: boolean, method = "POST"): Promise<{ status: number; body: string }> => new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json" };
    if (origin) Object.assign(headers, { origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" });
    const req = request({ host: "127.0.0.1", port: s.port, path: "/api/assistant/detect", method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end("{}");
  });
  try {
    saveGateway(home, { name: "Saved", endpoint: `http://127.0.0.1:${g.port}/v1`, key: KEY });
    assert.equal((await send(false)).status, 403);
    const r = await send(true);
    assert.equal(r.status, 200);
    assert.ok(!r.body.includes(KEY));
    const rows = (JSON.parse(r.body) as { gateways: Record<string, unknown>[] }).gateways;
    assert.equal(rows.length, 2);
    const id = rows[0]!["gatewayId"] as string;
    assert.deepEqual(rows[0], { kind: "lmstudio", port: g.port, endpoint: `http://127.0.0.1:${g.port}/v1`, gatewayId: id, name: "Saved", state: "ready", models: 1, routes: [], suggested: "a", confirmed: false });
    assert.deepEqual(rows[1], { kind: "ollama", port: closed, endpoint: `http://127.0.0.1:${closed}/v1`, name: "ollama", state: "absent", confirmed: false });
  } finally {
    await s.close();
    await g.close();
    rmSync(home, { recursive: true, force: true });
  }
});
