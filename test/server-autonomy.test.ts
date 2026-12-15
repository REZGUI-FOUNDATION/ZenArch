import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { readAutonomy } from "../src/core/autonomy-store.ts";
import { autonomyRoute } from "../src/server/autonomy-route.ts";
import { startServer } from "../src/server/http.ts";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/autonomy", method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => {
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse(out) as Record<string, unknown>;
        } catch {
          // refusals from http.ts are plain text
        }
        resolve({ status: res.statusCode ?? 0, body });
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

describe("autonomy route (P4-037)", () => {
  it("reads the rules and saves a confirmed same-origin change from the board", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-autonomy-route-"));
    const s = await startServer({ home, port: 0, token: "tok", routes: [autonomyRoute(home)] });
    const write = (b: unknown, extra: Record<string, string> = {}) =>
      call(s.port, "POST", { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json", ...extra }, JSON.stringify(b));
    try {
      const got = await call(s.port, "GET", { "x-zenarch-token": "tok" });
      assert.equal(got.status, 200);
      assert.deepEqual(got.body["rules"], []);
      assert.equal(got.body["default"], "ask");
      assert.ok((got.body["kinds"] as string[]).includes("publish"));
      const rules = [{ kind: "edit-project-files", project: "site", decision: "allow" }];
      assert.equal((await write({ rules })).status, 400, "no confirm, no change");
      assert.equal((await call(s.port, "POST", { "x-zenarch-token": "tok", "content-type": "application/json" }, JSON.stringify({ rules, confirm: true }))).status, 403, "no Origin");
      assert.equal((await call(s.port, "GET", {})).status, 401, "no token");
      assert.deepEqual(readAutonomy(home), []);
      const ok = await write({ rules, confirm: true });
      assert.equal(ok.status, 200);
      assert.deepEqual(readAutonomy(home), rules);
      assert.equal((await write({ rules: [{ kind: "all", decision: "allow" }], confirm: true })).status, 400);
    } finally {
      await s.close();
    }
  });
});
