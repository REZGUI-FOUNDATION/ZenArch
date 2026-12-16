// Task P6-071: the capture sort and rules routes, and the suggestion in the capture list.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { saveCaptureLink } from "../src/core/captures.ts";
import type { Phone } from "../src/core/phones.ts";
import { captureSortRoute } from "../src/server/capture-sort-route.ts";
import { capturesRoute } from "../src/server/captures-route.ts";
import type { Route } from "../src/server/http.ts";
import { startServer } from "../src/server/http.ts";
import { phoneOf } from "../src/server/phone-request.ts";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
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
const auditText = (h: string) => readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("");

describe("capture sort routes (P6-071)", () => {
  it("adds a rule, lists the suggestion, sorts and clears from the PC; refuses bad input", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-capture-sort-route-"));
    const c = saveCaptureLink(home, "https://docs.example.org/a", undefined, "pc", new Date(Date.UTC(2026, 11, 16, 9)));
    const s = await startServer({ home, port: 0, token: "tok", routes: [capturesRoute(home), captureSortRoute(home)] });
    try {
      assert.equal((await call(s.port, "POST", "/api/captures/rules", { domain: "example.org", project: "/work/docs" })).status, 200);
      assert.deepEqual((await call(s.port, "GET", "/api/captures/rules")).body["rules"], [{ domain: "example.org", project: "/work/docs" }]);
      const list = (await call(s.port, "GET", "/api/captures")).body["captures"] as { suggestion: unknown }[];
      assert.deepEqual(list[0]?.suggestion, { project: "/work/docs", why: "rule" });
      const sorted = await call(s.port, "POST", "/api/captures/sort", { id: c.id, project: "/work/docs" });
      assert.equal((sorted.body["capture"] as { project: string }).project, "/work/docs");
      assert.equal(((await call(s.port, "GET", "/api/captures")).body["captures"] as { suggestion: unknown }[])[0]?.suggestion, null);
      assert.equal((await call(s.port, "POST", "/api/captures/sort", { id: c.id, project: null })).status, 200);
      assert.equal((await call(s.port, "POST", "/api/captures/sort", { id: c.id })).status, 400);
      assert.equal((await call(s.port, "POST", "/api/captures/sort", { id: "nope", project: "/x" })).status, 404);
      assert.equal((await call(s.port, "GET", "/api/captures/sort")).status, 405);
      assert.equal((await call(s.port, "POST", "/api/captures/rules/remove", { domain: "example.org" })).status, 200);
      assert.equal((await call(s.port, "POST", "/api/captures/rules/remove", { domain: "example.org" })).status, 404);
      const log = auditText(home);
      assert.equal((log.match(/"capture\.sort"/g) ?? []).length, 2);
      assert.ok(log.includes('"capture.rule.add"') && log.includes('"capture.rule.remove"'));
    } finally {
      await s.close();
    }
  });

  it("a paired phone may sort, as the human on that phone, but not change the rules", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-capture-sort-phone-"));
    const c = saveCaptureLink(home, "https://example.org/", undefined, "pc", new Date(Date.UTC(2026, 11, 16, 9)));
    const phone = { id: "0f0e0d0c-0b0a-4000-8000-000000000001" } as Phone;
    const asPhone: Route = async (req) => (phoneOf.set(req, phone), false);
    const s = await startServer({ home, port: 0, token: "tok", routes: [asPhone, captureSortRoute(home)] });
    try {
      assert.equal((await call(s.port, "POST", "/api/captures/sort", { id: c.id, project: "/work/a" })).status, 200);
      assert.equal((await call(s.port, "POST", "/api/captures/rules", { domain: "a.org", project: "/x" })).status, 403);
      assert.equal((await call(s.port, "GET", "/api/captures/rules")).status, 403);
      assert.ok(auditText(home).includes(`"human:phone:${phone.id}"`));
    } finally {
      await s.close();
    }
  });
});
