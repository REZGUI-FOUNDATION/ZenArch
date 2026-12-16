import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readLeadCap } from "../src/core/limits.ts";
import { agentsRoute } from "../src/server/agents-route.ts";
import { startServer } from "../src/server/http.ts";
import { fetchSlots, parseSlots, saveCap } from "../ui/src/lib/lead-cap.ts";

function call(port: number, method: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/agents/limits", method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => { let json: Record<string, unknown> = {}; try { json = JSON.parse(out) as Record<string, unknown>; } catch { /* a plain-text answer */ } resolve({ status: res.statusCode ?? 0, json, text: out }); });
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("GET and POST /api/agents/limits: the cap, the free slots, audited changes only", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-cap-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRoute(home)] });
  try {
    assert.deepEqual((await call(s.port, "GET")).json, { cap: 1, running: 0, free: 1, max: 16 });
    const r = await call(s.port, "POST", { leads: 3 });
    assert.deepEqual([r.status, r.json["cap"], r.json["free"]], [200, 3, 3]);
    assert.equal(readLeadCap(home), 3);
    assert.equal((await call(s.port, "POST", { leads: 3 })).status, 200, "the same value is no change");
    for (const leads of [0, 17, 2.5, "2", null]) assert.equal((await call(s.port, "POST", { leads })).status, 400, String(leads));
    assert.equal(readLeadCap(home), 3, "a refused value changes nothing");
    const put = await call(s.port, "PUT", {});
    assert.equal(put.status, 405);
    assert.match(put.text, /GET and HEAD only/);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.split('"action":"limits.change"').length - 1, 1, "one change, one audit entry");
    assert.ok(audit.includes('"from":1') && audit.includes('"to":3'));
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("the Settings client reads and saves the cap, and keeps a refusal's reason", async () => {
  assert.deepEqual(parseSlots({ cap: 2, running: 1, free: 1, max: 16 }), { cap: 2, running: 1, free: 1, max: 16 });
  assert.equal(parseSlots({ cap: -1, running: 0, free: 0, max: 16 }), undefined);
  assert.equal(parseSlots(null), undefined);
  const ok = (async () => new Response(JSON.stringify({ cap: 2, running: 0, free: 2, max: 16 }))) as typeof fetch;
  assert.equal((await fetchSlots(ok))?.cap, 2);
  assert.deepEqual(await saveCap(2, ok), { ok: true, slots: { cap: 2, running: 0, free: 2, max: 16 } });
  const bad = (async () => new Response(JSON.stringify({ error: "too big" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await saveCap(99, bad), { ok: false, why: "too big" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.deepEqual(await saveCap(2, down), { ok: false });
  assert.equal(await fetchSlots(down), undefined);
});
