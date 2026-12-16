// Task P6-072: the bots registry routes.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { botsRoute } from "../src/server/bots-route.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown, origin = `http://127.0.0.1:${port}`): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json", origin, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let text = "";
      res.on("data", (c: Buffer) => (text += c.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const bot = { profile: 1, id: "release-notes", name: "Release notes bot", channel: "channel:telegram", owner: "human", capabilities: ["send-message"], autonomy: "ask", ceiling: "L2" };

test("bots routes: add, list, change, remove; bad profiles, unknown ids and cross-site writes refused; audited", async () => {
  for (const p of ["/api/bots", "/api/bots/change", "/api/bots/remove"]) assert.ok(WRITE_PATHS.includes(p), p);
  const home = mkdtempSync(path.join(tmpdir(), "zen-bots-route-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [botsRoute(home)] });
  try {
    assert.deepEqual((await call(s.port, "GET", "/api/bots")).body["bots"], []);
    assert.equal((await call(s.port, "POST", "/api/bots", bot)).status, 201);
    assert.equal((await call(s.port, "POST", "/api/bots", bot)).status, 400, "the id must be new");
    const bad = await call(s.port, "POST", "/api/bots", { ...bot, id: "other", ceiling: "L3" });
    assert.equal(bad.status, 400);
    assert.equal(typeof bad.body["error"], "string");
    assert.equal((await call(s.port, "POST", "/api/bots", { ...bot, id: "x" }, "http://evil.example")).status, 403);
    assert.equal((await call(s.port, "POST", "/api/bots/change", { ...bot, autonomy: "rules" })).status, 200);
    assert.equal(((await call(s.port, "GET", "/api/bots")).body["bots"] as { autonomy: string }[])[0]?.autonomy, "rules");
    assert.equal((await call(s.port, "POST", "/api/bots/change", { ...bot, id: "nobody" })).status, 404);
    assert.equal((await call(s.port, "POST", "/api/bots/remove", { id: "nobody" })).status, 404);
    assert.equal((await call(s.port, "POST", "/api/bots/remove", {})).status, 400);
    assert.deepEqual((await call(s.port, "POST", "/api/bots/remove", { id: bot.id })).body["bots"], []);
    assert.equal((await call(s.port, "GET", "/api/bots/remove")).status, 405);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    for (const a of ["bot.add", "bot.change", "bot.remove", "bot.refused"]) assert.ok(audit.includes(`"${a}"`), a);
  } finally {
    await s.close();
  }
});
