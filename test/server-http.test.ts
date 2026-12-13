import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../src/server/http.ts";

type Res = { status: number; headers: Record<string, string | string[] | undefined>; body: string };
function call(port: number, p: string, headers: Record<string, string> = {}, method = "GET"): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("refuses any bind address other than 127.0.0.1", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-http-"));
  for (const host of ["0.0.0.0", "::", "localhost"]) await assert.rejects(startServer({ home, port: 0, host }));
});

test("token becomes a cookie, then the API answers; attacks are refused", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-http-"));
  const s = await startServer({ home, port: 0, token: "secret-token" });
  try {
    assert.match(s.startUrl, /^http:\/\/127\.0\.0\.1:\d+\/\?token=secret-token$/);
    assert.equal((await call(s.port, "/api/sitrep")).status, 401);
    const wrong = await call(s.port, "/?token=nope");
    assert.equal(wrong.status, 401);
    assert.equal(wrong.headers["set-cookie"], undefined);
    const swap = await call(s.port, "/?token=secret-token");
    assert.equal(swap.status, 303);
    assert.equal(swap.headers["location"], "/");
    const cookie = String(swap.headers["set-cookie"]).split(";")[0]!;
    assert.match(String(swap.headers["set-cookie"]), /HttpOnly; SameSite=Strict/);
    const ok = await call(s.port, "/api/sitrep", { cookie });
    assert.equal(ok.status, 200);
    assert.ok(Array.isArray(JSON.parse(ok.body).sessions));
    assert.match(String(ok.headers["content-security-policy"]), /default-src 'none'/);
    assert.equal((await call(s.port, "/api/sitrep", { "x-zenarch-token": "secret-token" })).status, 200);
    assert.equal((await call(s.port, "/", { cookie })).status, 200);
    assert.equal((await call(s.port, "/nope", { cookie })).status, 404);
    assert.equal((await call(s.port, "/api/sitrep", { cookie, host: "evil.example" })).status, 421);
    assert.equal((await call(s.port, "/api/sitrep", { cookie, origin: "http://evil.example" })).status, 403);
    assert.equal((await call(s.port, "/api/sitrep", { cookie, "sec-fetch-site": "cross-site" })).status, 403);
    for (const m of ["POST", "PUT", "DELETE"]) assert.equal((await call(s.port, "/api/sitrep", { cookie }, m)).status, 405);
  } finally {
    await s.close();
  }
});
