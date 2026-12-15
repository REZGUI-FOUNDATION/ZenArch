// Task P6-042: POST /connect/hook takes only a live webhook token, from a program; one redacted journal record a call.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addConnection, revokeConnection } from "../src/core/connections.ts";
import { Journal } from "../src/core/journal.ts";
import { connectRoute } from "../src/server/connect-route.ts";
import { HOOK_RATE_PER_MINUTE, MAX_HOOK_BYTES } from "../src/server/hook-route.ts";
import { startServer } from "../src/server/http.ts";

const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");

function post(port: number, p: string, headers: Record<string, string>, body = ""): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end(body);
  });
}

describe("incoming webhooks (P6-042)", () => {
  it("journals a webhook's body redacted, and refuses other tokens, web pages, big bodies and other types", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-hook-"));
    const hook = addConnection(home, { kind: "human" }, { name: "builds", kind: "webhook" });
    const bridge = addConnection(home, { kind: "human" }, { name: "builder", kind: "agent" }).token;
    const s = await startServer({ home, port: 0, token: "server-token", connect: connectRoute(home) });
    const json = { "content-type": "application/json" };
    const as = (token: string) => ({ ...json, "x-zenarch-connection": token });
    try {
      assert.equal(await post(s.port, "/connect/hook", as(hook.token), JSON.stringify({ build: "green", key: fakeKey })), 200);
      assert.equal(await post(s.port, "/connect/hook", { "content-type": "text/plain; charset=utf-8", authorization: `Bearer ${hook.token}` }, "deploy done"), 200);
      assert.equal(await post(s.port, "/connect/hook", as(bridge), "{}"), 401, "a bridge token is not a webhook token");
      assert.equal(await post(s.port, "/connect/hook", { ...json, "x-zenarch-token": "server-token" }, "{}"), 401);
      assert.equal(await post(s.port, "/connect/hook", { ...as(hook.token), origin: `http://127.0.0.1:${s.port}` }, "{}"), 403);
      assert.equal(await post(s.port, "/connect/hook", { ...as(hook.token), "sec-fetch-site": "cross-site" }, "{}"), 403);
      assert.equal(await post(s.port, "/connect/hook", { ...as(hook.token), "content-type": "text/html" }, "<p>"), 415);
      assert.equal(await post(s.port, "/connect/hook", as(hook.token), "x".repeat(MAX_HOOK_BYTES + 1)), 413);
      revokeConnection(home, { kind: "human" }, hook.connection.id);
      assert.equal(await post(s.port, "/connect/hook", as(hook.token), "{}"), 401);
    } finally {
      await s.close();
    }
    const recs = new Journal(home).readAll().records;
    assert.deepEqual(recs.map((r) => r.type), ["webhook.received", "webhook.received"]);
    assert.equal(recs[0]!.source, `hook:${hook.connection.id}`);
    const first = recs[0]!.data as { name: string; label: { level: string }; body: string };
    assert.equal(first.name, "builds");
    assert.equal(first.label.level, "S3");
    assert.ok(!JSON.stringify(recs).includes(fakeKey));
    assert.deepEqual((recs[1]!.data as { body: string; label: { level: string } }).body, "deploy done");
  });

  it("answers 429 past 30 calls a minute for one hook", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-hook-"));
    const { token } = addConnection(home, { kind: "human" }, { name: "builds", kind: "webhook" });
    let now = Date.UTC(2026, 11, 15, 10, 0);
    const s = await startServer({ home, port: 0, token: "server-token", connect: connectRoute(home, () => now) });
    const h = { "content-type": "application/json", "x-zenarch-connection": token };
    try {
      for (let i = 0; i < HOOK_RATE_PER_MINUTE; i++) assert.equal(await post(s.port, "/connect/hook", h, "{}"), 200);
      assert.equal(await post(s.port, "/connect/hook", h, "{}"), 429);
      now += 60_000;
      assert.equal(await post(s.port, "/connect/hook", h, "{}"), 200);
    } finally {
      await s.close();
    }
  });
});
