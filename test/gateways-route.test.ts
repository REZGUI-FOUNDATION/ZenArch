import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { Server } from "node:http";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";

const KEY_A = ["fake", "gateway", "A", "secret"].join("-");
const KEY_B = ["fake", "gateway", "B", "secret"].join("-");

/** A loopback gateway that lists two models and remembers the Authorization header of each call. */
async function gateway(): Promise<{ url: string; auth: (string | undefined)[]; close(): Promise<void> }> {
  const auth: (string | undefined)[] = [];
  const server: Server = createServer((req, res) => {
    auth.push(req.headers.authorization);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "m2" }, { id: "m1" }] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, auth, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

type Res = { status: number; json: Record<string, unknown>; body: string };
function call(port: number, method: string, p: string, body?: unknown, origin = true): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json" };
  if (origin) Object.assign(headers, { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown>, body: out }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("gateways: add, list without keys, test each with its own key, use, remove, all audited", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-gw-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  const a = await gateway();
  const b = await gateway();
  const bodies: string[] = [];
  const post = async (p: string, body: unknown): Promise<Res> => {
    const r = await call(s.port, "POST", p, body);
    bodies.push(r.body);
    return r;
  };
  try {
    const added = await post("/api/assistant/gateways", { name: "Gateway A", endpoint: a.url, key: KEY_A });
    assert.equal(added.status, 200);
    const idA = added.json["id"] as string;
    const idB = (await post("/api/assistant/gateways", { name: "Gateway B", endpoint: b.url, images: true, key: KEY_B })).json["id"] as string;
    assert.notEqual(idA, idB);

    const pub = (await call(s.port, "GET", "/api/assistant")).json;
    bodies.push(JSON.stringify(pub));
    assert.deepEqual(pub["gateways"], [
      { id: idA, name: "Gateway A", endpoint: a.url, images: false, keySet: true },
      { id: idB, name: "Gateway B", endpoint: b.url, images: true, keySet: true },
    ]);
    assert.equal(pub["active"], idA, "the first saved gateway is active");

    // Each saved key goes only to its own gateway.
    assert.deepEqual((await post("/api/assistant/test", { id: idB })).json, { ok: true, models: ["m1", "m2"], routes: [], suggested: "m1" });
    assert.equal(b.auth.at(-1), `Bearer ${KEY_B}`);
    await post("/api/assistant/test", { id: idA });
    assert.equal(a.auth.at(-1), `Bearer ${KEY_A}`);
    await post("/api/assistant/test", { id: idA, endpoint: b.url });
    assert.equal(b.auth.at(-1), undefined, "A's key never goes to B's endpoint");
    assert.equal((await post("/api/assistant/test", { id: "nope" })).json["ok"], false);

    const used = await post("/api/assistant/use", { id: idB, model: "m2" });
    assert.equal(used.status, 200);
    assert.equal(used.json["active"], idB);
    assert.deepEqual((used.json["local"] as Record<string, unknown>)["model"], "m2");

    // Edit: rename and remove B's key; then remove A.
    const edited = await post("/api/assistant/gateways", { id: idB, name: "B2", endpoint: b.url, key: "" });
    assert.deepEqual((edited.json["gateways"] as { name: string; keySet: boolean }[]).map((g) => [g.name, g.keySet]), [["Gateway A", true], ["B2", false]]);
    const removed = await post("/api/assistant/gateways/remove", { id: idA });
    assert.equal(removed.status, 200);
    assert.deepEqual((removed.json["gateways"] as { id: string }[]).map((g) => g.id), [idB]);

    // Wrong input is refused.
    assert.equal((await post("/api/assistant/gateways", { name: "x", endpoint: "http://example.com/v1" })).status, 400);
    assert.equal((await post("/api/assistant/gateways", { name: 5, endpoint: a.url })).status, 400);
    assert.equal((await post("/api/assistant/gateways/remove", { id: idA })).status, 404);
    assert.equal((await post("/api/assistant/use", { id: idB })).status, 400);
    assert.equal((await post("/api/assistant/use", { id: "nope", model: "m" })).status, 400);
    assert.equal((await call(s.port, "POST", "/api/assistant/gateways", { name: "x", endpoint: a.url }, false)).status, 403);

    for (const body of bodies) assert.ok(!body.includes(KEY_A) && !body.includes(KEY_B));
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal((audit.match(/assistant\.gateway\.save/g) ?? []).length, 3);
    assert.match(audit, /assistant\.gateway\.use/);
    assert.match(audit, /assistant\.gateway\.remove/);
    assert.ok(!audit.includes(KEY_A) && !audit.includes(KEY_B), "no key in the audit log");
  } finally {
    await a.close();
    await b.close();
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
