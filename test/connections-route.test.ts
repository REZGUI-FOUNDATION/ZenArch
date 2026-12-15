// Task P5-016: the connection screen's routes.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import type { JournalRecord } from "../src/core/journal.ts";
import { connectionsRoute, connectionViews } from "../src/server/connections-route.ts";
import { startServer } from "../src/server/http.ts";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown, sameOrigin = true): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json" }, sameOrigin ? { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" } : {});
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(out) as Record<string, unknown>;
        } catch {
          // plain-text refusal
        }
        resolve({ status: res.statusCode ?? 0, body: parsed });
      });
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

describe("connection screen routes (P5-016)", () => {
  it("adds with confirm (token shown once), lists, revokes; refuses without confirm or same origin", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-conn-route-"));
    const s = await startServer({ home, port: 0, token: "tok", routes: [connectionsRoute(home)] });
    try {
      assert.equal((await call(s.port, "POST", "/api/connections", { name: "bot", kind: "bot" })).status, 400, "no confirm");
      assert.equal((await call(s.port, "POST", "/api/connections", { name: "bot", kind: "bot", confirm: true }, false)).status, 403, "not same origin");
      const added = await call(s.port, "POST", "/api/connections", { name: "bot", kind: "bot", confirm: true });
      assert.equal(added.status, 200);
      assert.match(String(added.body["token"]), /^[0-9a-f]{64}$/);
      const id = (added.body["connection"] as { id: string }).id;
      const list = await call(s.port, "GET", "/api/connections");
      const rows = list.body["connections"] as { id: string; quiet: boolean; tokenHash?: string }[];
      assert.deepEqual(rows.map((r) => [r.id, r.quiet, r.tokenHash]), [[id, true, undefined]]);
      assert.equal(JSON.stringify(list.body).includes(String(added.body["token"])), false, "the token is never listed");
      assert.equal((await call(s.port, "POST", "/api/connections", { name: "", kind: "bot", confirm: true })).status, 400);
      const revoked = await call(s.port, "POST", "/api/connections/revoke", { id, confirm: true });
      assert.ok((revoked.body["connection"] as { revoked?: string }).revoked);
    } finally {
      await s.close();
    }
  });

  it("views: last event and beat; quiet after 90 s without either", () => {
    const c = [{ id: "c1", name: "n", kind: "tool" as const, created: "2026-12-15T09:00:00Z" }];
    const r = (type: string, ts: string, data: unknown = {}): JournalRecord => ({ v: 1, id: ts, ts, type, data, source: "bridge:c1" });
    const recs = [r("bridge.event", "2026-12-15T10:00:00Z", { state: "working", message: "step 1" }), r("bridge.heartbeat", "2026-12-15T10:00:30Z")];
    const [v] = connectionViews(c, recs, new Date("2026-12-15T10:01:00Z"));
    assert.deepEqual([v!.state, v!.message, v!.lastBeat, v!.quiet], ["working", "step 1", "2026-12-15T10:00:30Z", false]);
    assert.equal(connectionViews(c, recs, new Date("2026-12-15T10:02:01Z"))[0]!.quiet, true);
  });
});
