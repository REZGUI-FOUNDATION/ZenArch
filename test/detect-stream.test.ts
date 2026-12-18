// P6-163: the look for gateways streams each place as it answers, and the second sign no longer waits for the model list.
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { discoverGateways } from "../src/core/gateway-discovery.ts";
import type { DiscoveredGateway } from "../src/core/gateway-discovery.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";
import { parseDetectLine, stillLooking } from "../ui/src/lib/detect-stream.ts";
import type { Found } from "../ui/src/lib/connect-screen.ts";

/** A gateway that answers after `ms`: a model list on /models and `root` on anything else. */
async function slow(ms: number, root = "<title>FreeLLMAPI</title>"): Promise<{ port: number; close(): Promise<void> }> {
  const server = createServer((q: IncomingMessage, res: ServerResponse) => setTimeout(() => {
    if (res.destroyed) return;
    const models = q.url?.endsWith("/models") === true;
    res.writeHead(200, { "content-type": models ? "application/json" : "text/html" });
    res.end(models ? JSON.stringify({ data: [{ id: "m" }] }) : root);
  }, ms));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return { port: (server.address() as AddressInfo).port, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-dstream-"));

test("discovery: each row comes as soon as its place answered; the sign is read at the same time as the model list", async () => {
  const home = tmp();
  const fast = await slow(0);
  const late = await slow(400);
  const sign = (b: string): boolean => b.includes("FreeLLMAPI");
  try {
    const order: string[] = [];
    let expected: number | undefined;
    const t0 = Date.now();
    const rows = await discoverGateways(home, {
      places: [{ kind: "freellmapi", name: "late", port: late.port, sign }, { kind: "ollama", name: "fast", port: fast.port }],
      onTargets: (p) => { expected = p.length; },
      onRow: (r: DiscoveredGateway) => order.push(r.name),
    });
    const took = Date.now() - t0;
    assert.equal(expected, 2);
    assert.deepEqual(order, ["fast", "late"], "the fast place does not wait for the slow one");
    assert.equal(rows[0]!.confirmed, true, "the sign is still read");
    // Model list 400 ms and root 400 ms overlap: well under the 800 ms they took one after the other.
    assert.ok(took < 750, `took ${took} ms`);
  } finally {
    await fast.close();
    await late.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("route: POST /api/assistant/detect with stream answers NDJSON: installs, expect, one gateway per place, done", async () => {
  const home = tmp();
  const g = await slow(0);
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home, { places: [{ kind: "ollama", name: "ollama", port: g.port }] })] });
  try {
    const body = await new Promise<{ type: string; text: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/assistant/detect", method: "POST", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" } }, (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => resolve({ type: String(res.headers["content-type"]), text: out }));
      });
      req.on("error", reject);
      req.end(JSON.stringify({ stream: true }));
    });
    assert.match(body.type, /ndjson/);
    const parts = body.text.trim().split("\n").map((l) => parseDetectLine(l));
    assert.deepEqual(parts.map((p) => p?.kind), ["installs", "expect", "row", "done"]);
    const row = parts[2];
    assert.ok(row?.kind === "row" && row.row.state === "ready" && row.row.port === g.port);
  } finally {
    await s.close();
    await g.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("ui: a tile looks until its own places answered, or one of its kind is ready", () => {
  const row = (kind: string, port: number, state: Found["state"], gatewayId?: string): Found => ({ kind, port, endpoint: `http://127.0.0.1:${port}/v1`, name: kind, state, confirmed: false, ...(gatewayId === undefined ? {} : { gatewayId }) });
  const places = [{ kind: "freellmapi", port: 31415 }, { kind: "freellmapi", port: 3001 }, { kind: "ollama", port: 11434 }, { kind: "other", port: 9000, gatewayId: "g1" }];
  assert.equal(stillLooking("ollama", undefined, [], false), true, "before the places are known every tile looks");
  assert.equal(stillLooking("ollama", places, [row("ollama", 11434, "absent")], false), false);
  assert.equal(stillLooking("freellmapi", places, [row("freellmapi", 31415, "absent")], false), true, "one of two ports still to answer");
  assert.equal(stillLooking("freellmapi", places, [row("freellmapi", 31415, "ready")], false), false, "a ready port is enough");
  assert.equal(stillLooking("gw:g1", places, [], false), true);
  assert.equal(stillLooking("gw:g1", places, [row("other", 9000, "error", "g1")], false), false);
  assert.equal(stillLooking("omniroute", places, [], false), false, "a kind with no place asked does not look");
  assert.equal(stillLooking("ollama", places, [], true), false, "the end of the answer ends every look");
  assert.equal(parseDetectLine("not json"), undefined);
  assert.equal(parseDetectLine(JSON.stringify({ gateway: { kind: 1 } })), undefined);
});
