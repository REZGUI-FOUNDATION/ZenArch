// Task P5-013: /connect/events and /connect/heartbeat take only a live connection token, from a tool.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addConnection, revokeConnection } from "../src/core/connections.ts";
import { Journal } from "../src/core/journal.ts";
import { connectRoute, rateLimiter } from "../src/server/connect-route.ts";
import { startServer } from "../src/server/http.ts";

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

describe("the connect door (P5-013)", () => {
  it("journals events and heartbeats of a live connection; refuses web pages, the server token and revoked tokens", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-connect-"));
    const { connection, token } = addConnection(home, { kind: "human" }, { name: "builder", kind: "agent" });
    const s = await startServer({ home, port: 0, token: "server-token", connect: connectRoute(home) });
    const tool = { "x-zenarch-connection": token, "content-type": "application/json" };
    const ev = JSON.stringify({ v: 1, state: "working", message: "step 2 of 3" });
    try {
      assert.equal(await post(s.port, "/connect/events", tool, ev), 200);
      assert.equal(await post(s.port, "/connect/heartbeat", tool), 200);
      assert.equal(await post(s.port, "/connect/events", tool, JSON.stringify({ v: 1, state: "done" })), 400);
      assert.equal(await post(s.port, "/connect/events", { ...tool, origin: `http://127.0.0.1:${s.port}` }, ev), 403, "even our own page");
      assert.equal(await post(s.port, "/connect/events", { "x-zenarch-token": "server-token", "content-type": "application/json" }, ev), 401, "the server token is not a connection token");
      assert.equal(await post(s.port, "/api/tasks", { "x-zenarch-token": token, "content-type": "application/json" }, "{}"), 401, "a connection token works nowhere else");
      assert.equal(await post(s.port, "/connect/other", tool, ev), 405, "POST only on the two paths");
      const hook = addConnection(home, { kind: "human" }, { name: "builds", kind: "webhook" }).token;
      assert.equal(await post(s.port, "/connect/events", { ...tool, "x-zenarch-connection": hook }, ev), 401, "a webhook token is not a bridge token (P6-048)");
      revokeConnection(home, { kind: "human" }, connection.id);
      assert.equal(await post(s.port, "/connect/events", tool, ev), 401);
    } finally {
      await s.close();
    }
    const recs = new Journal(home).readAll().records;
    assert.deepEqual(recs.map((r) => r.type), ["bridge.event", "bridge.heartbeat"]);
    assert.equal(recs[0]!.source, `bridge:${connection.id}`);
    assert.deepEqual(recs[0]!.data, { connection: connection.id, name: "builder", kind: "agent", v: 1, state: "working", message: "step 2 of 3" });
  });

  it("rate limit: at most N per connection per second", () => {
    let now = 0;
    const allow = rateLimiter(3, () => now);
    assert.deepEqual([allow("a"), allow("a"), allow("a"), allow("a"), allow("b")], [true, true, true, false, true]);
    now = 1000;
    assert.equal(allow("a"), true);
  });
});
