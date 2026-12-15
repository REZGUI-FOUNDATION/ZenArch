// Task P5-012 (board 15/12/2026, Q7): a tool gets its connection token only after the human
// confirmed the six-digit code and the tool's name on screen.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { connectionForToken, listConnections } from "../src/core/connections.ts";
import { MAX_PENDING, PAIR_TTL_MS, PairingBook } from "../src/core/pairing.ts";
import { connectRoute } from "../src/server/connect-route.ts";
import { connectionsRoute } from "../src/server/connections-route.ts";
import { startServer } from "../src/server/http.ts";

const temp = () => mkdtempSync(path.join(tmpdir(), "zen-pair-"));

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, p: string, body: unknown, browser: boolean, method = "POST"): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "content-type": "application/json" };
  if (browser) Object.assign(headers, { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out.startsWith("{") ? (JSON.parse(out) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(method === "GET" ? undefined : JSON.stringify(body));
  });
}

describe("pairing a bridged tool (P5-012)", () => {
  it("no token before the human confirms the right code; the token is given once", () => {
    const home = temp();
    let now = Date.parse("2026-12-15T10:00:00Z");
    const book = new PairingBook(home, () => now);
    const p = book.request(" builder ", "agent");
    assert.match(p.code, /^\d{6}$/);
    assert.deepEqual(book.pending().map((x) => [x.name, x.code]), [["builder", p.code]]);
    assert.deepEqual(book.claim(p.id), { state: "waiting" });
    assert.throws(() => book.confirm(p.id, p.code === "000000" ? "000001" : "000000"), /does not match/);
    assert.deepEqual(listConnections(home), [], "nothing added on a wrong code");
    book.confirm(p.id, p.code);
    const claim = book.claim(p.id);
    assert.equal(claim.state, "paired");
    if (claim.state === "paired") assert.equal(connectionForToken(home, claim.token)?.name, "builder");
    assert.deepEqual(book.claim(p.id), { state: "gone" }, "once only");
    const q = book.request("bot", "bot");
    book.refuse(q.id);
    assert.deepEqual(book.claim(q.id), { state: "gone" });
    const r = book.request("late", "tool");
    now += PAIR_TTL_MS + 1;
    assert.throws(() => book.confirm(r.id, r.code), /expired/);
    assert.throws(() => book.request("", "tool"), /needs a name/);
    assert.throws(() => book.request("x", "admin"), /known kind/);
  });

  it("at most MAX_PENDING requests wait at once; a refused one frees its place", () => {
    const book = new PairingBook(temp());
    const asked = Array.from({ length: MAX_PENDING }, (_, i) => book.request(`tool ${i}`, "tool"));
    assert.throws(() => book.request("one more", "tool"), /too many pairings/);
    book.refuse(asked[0]!.id);
    assert.equal(book.request("one more", "tool").name, "one more");
  });

  it("end to end: tool asks, screen lists, human confirms, tool claims; web pages are refused", async () => {
    const home = temp();
    const book = new PairingBook(home);
    const s = await startServer({ home, port: 0, token: "tok", connect: connectRoute(home, undefined, book), routes: [connectionsRoute(home, undefined, book)] });
    try {
      assert.equal((await call(s.port, "/connect/pair", { name: "web", kind: "tool" }, true)).status, 403, "a page cannot ask to pair");
      const asked = await call(s.port, "/connect/pair", { name: "builder", kind: "agent" }, false);
      assert.equal(asked.status, 200);
      const id = String(asked.body["pairing"]);
      assert.equal((await call(s.port, "/connect/pair/claim", { pairing: id }, false)).status, 202);
      const screen = await call(s.port, "/api/connections", undefined, true, "GET");
      assert.deepEqual((screen.body["pending"] as { name: string; code: string }[]).map((x) => [x.name, x.code]), [["builder", asked.body["code"]]]);
      assert.equal((await call(s.port, "/api/connections/pair", { id, code: asked.body["code"], confirm: true }, false)).status, 401, "the confirm needs the board's token");
      assert.equal((await call(s.port, "/api/connections/pair", { id, code: asked.body["code"] }, true)).status, 400, "confirm first");
      assert.equal((await call(s.port, "/api/connections/pair", { id, code: asked.body["code"], confirm: true }, true)).status, 200);
      const got = await call(s.port, "/connect/pair/claim", { pairing: id }, false);
      assert.equal(got.status, 200);
      assert.match(String(got.body["token"]), /^[0-9a-f]{64}$/);
      assert.equal((await call(s.port, "/connect/pair/claim", { pairing: id }, false)).status, 404);
    } finally {
      await s.close();
    }
  });
});
