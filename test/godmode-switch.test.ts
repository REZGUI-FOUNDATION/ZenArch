import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { halt, resume } from "../src/core/halt.ts";
import { readPolicy } from "../src/core/policy-store.ts";
import { policyRoute } from "../src/server/policy-route.ts";
import { startServer } from "../src/server/http.ts";
import { getMode, parseGodmode, setGodmode } from "../ui/src/lib/godmode.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("the godmode switch (P2-038)", () => {
  it("the route reads godmode and the human turns it on and off, with a confirm", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-godmode-"));
    dirs.push(home);
    const s = await startServer({ home, port: 0, token: "tok", routes: [policyRoute(home)] });
    const call = (method: string, body?: unknown) =>
      new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
        const h = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
        const req = request({ host: "127.0.0.1", port: s.port, method, path: "/api/policy", headers: h }, (res) => {
          let text = "";
          res.on("data", (d) => (text += d));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(text) as Record<string, unknown> }));
        });
        req.on("error", reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    try {
      assert.equal((await call("GET")).body["godmode"], true, "the default");
      assert.equal((await call("POST", { op: "godmode-off" })).status, 400, "no confirm, no change");
      assert.equal(readPolicy(home).godmode, true);
      assert.equal((await call("POST", { op: "godmode-off", confirm: true })).body["godmode"], false);
      assert.equal(readPolicy(home).godmode, false);
      assert.equal((await call("POST", { op: "godmode-on", confirm: true })).body["godmode"], true);
      assert.equal(readPolicy(home).godmode, true);
      halt(home, { kind: "human" });
      resume(home, { kind: "human" });
      assert.equal((await call("GET")).body["godmode"], false, "after a resume godmode stays off until turned on");
    } finally {
      await s.close();
    }
  });

  it("the screen's data: only a boolean from the server counts, a failure is a failure", async () => {
    assert.equal(parseGodmode({ godmode: false }), false);
    for (const bad of [null, {}, { godmode: "on" }]) assert.equal(parseGodmode(bad), undefined);
    const seen: string[] = [];
    const ok = (async (_u: string | URL | Request, init?: RequestInit) => { seen.push(String(init?.body)); return new Response(JSON.stringify({ godmode: true })); }) as typeof fetch;
    assert.deepEqual(await setGodmode(true, ok), { ok: true, godmode: true });
    assert.deepEqual(await getMode(ok), { ok: true, godmode: true });
    assert.deepEqual(seen, ['{"op":"godmode-on","confirm":true}', "undefined"]);
    const bad = (async () => new Response(JSON.stringify({ error: "damaged" }), { status: 400 })) as typeof fetch;
    assert.deepEqual(await setGodmode(false, bad), { ok: false, why: "damaged" });
    const odd = (async () => new Response(JSON.stringify({ watch: {} }))) as typeof fetch;
    assert.deepEqual(await getMode(odd), { ok: false, why: "unexpected answer" });
    const down = (async () => { throw new Error("offline"); }) as typeof fetch;
    assert.deepEqual(await setGodmode(true, down), { ok: false, why: "offline" });
  });
});
