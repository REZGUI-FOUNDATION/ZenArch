// Task P6-003: the second listener for paired phones, off by default, its own guard.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { PairingCodes, pairPhone, revokePhone } from "../src/core/phones.ts";
import { send } from "../src/server/http.ts";
import { PHONE_COOKIE, phoneHost, phoneOf, phoneRefusal, startPhoneListener } from "../src/server/phone-listener.ts";
import { serve } from "../src/server/serve.ts";

const ADDRESS = "192.168.1.20";
const human = { kind: "human" as const };

function call(port: number, p: string, headers: Record<string, string>, method = "GET"): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let body = "";
      res.on("data", (c: Buffer) => (body += c.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("the phone listener (P6-003)", () => {
  it("checks Host, Origin, cross-site and method before anything else (pure)", () => {
    const host = phoneHost(ADDRESS, 3701);
    assert.equal(phoneHost("fd00::1", 3701), "[fd00::1]:3701");
    assert.equal(phoneRefusal({ method: "GET", host }, ADDRESS, 3701, "/"), undefined);
    assert.equal(phoneRefusal({ method: "GET", host: "127.0.0.1:3701" }, ADDRESS, 3701, "/"), 421);
    assert.equal(phoneRefusal({ method: "GET", host: "evil.example:3701" }, ADDRESS, 3701, "/"), 421);
    assert.equal(phoneRefusal({ method: "GET", host, origin: "http://127.0.0.1:3700" }, ADDRESS, 3701, "/"), 403);
    assert.equal(phoneRefusal({ method: "GET", host, fetchSite: "cross-site" }, ADDRESS, 3701, "/"), 403);
    assert.equal(phoneRefusal({ method: "POST", host }, ADDRESS, 3701, "/api/autonomy"), 405);
    assert.equal(phoneRefusal({ method: "POST", host }, ADDRESS, 3701, "/api/chat/launch"), 405);
    assert.equal(phoneRefusal({ method: "POST", host, origin: `http://${host}` }, ADDRESS, 3701, "/pair"), undefined);
  });

  it("serves a paired phone only, never the start token, and refuses a revoked phone at once", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-phone-listen-"));
    const codes = new PairingCodes();
    const { phone, token } = pairPhone(home, codes, { code: codes.create(home, human).code, name: "p" });
    const seen: string[] = [];
    const listener = await startPhoneListener({
      home, address: ADDRESS, port: 0, bind: "127.0.0.1",
      routes: [(req, res, url) => {
        if (url.pathname !== "/api/hello") return false;
        seen.push(phoneOf.get(req)?.id ?? "none");
        send(res, 200, "text/plain", "hi");
        return true;
      }],
    });
    const host = phoneHost(ADDRESS, listener.port);
    try {
      assert.equal((await call(listener.port, "/api/hello", { host })).status, 401, "no cookie");
      assert.match((await call(listener.port, "/", { host, accept: "text/html" })).body, /not paired/);
      assert.equal((await call(listener.port, "/api/hello?token=x", { host, cookie: `${PHONE_COOKIE}=${token}` })).status, 401, "never the start token");
      assert.equal((await call(listener.port, "/api/hello", { host: `127.0.0.1:${listener.port}`, cookie: `${PHONE_COOKIE}=${token}` })).status, 421);
      assert.equal((await call(listener.port, "/api/hello", { host, cookie: `${PHONE_COOKIE}=${token}` })).status, 200);
      assert.deepEqual(seen, [phone.id], "the route knows which phone asked");
      assert.equal((await call(listener.port, "/api/nothing", { host, cookie: `${PHONE_COOKIE}=${token}` })).status, 404);
      revokePhone(home, human, phone.id);
      assert.equal((await call(listener.port, "/api/hello", { host, cookie: `${PHONE_COOKIE}=${token}` })).status, 401, "revoked");
    } finally {
      await listener.close();
    }
  });

  it("is not started by serve when phone access is off (the default)", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-phone-off-"));
    const serving = await serve({ home, port: 0, paperclip: false, projectsDir: path.join(home, "none") });
    try {
      assert.equal(serving.phone, undefined);
    } finally {
      await serving.stop();
    }
  });
});
