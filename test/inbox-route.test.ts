// Task P6-049: GET /api/inbox and POST /api/inbox/read.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { saveCaptureLink } from "../src/core/captures.ts";
import { Journal } from "../src/core/journal.ts";
import { startServer } from "../src/server/http.ts";
import { inboxRoute } from "../src/server/inbox-route.ts";

const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out.startsWith("{") ? (JSON.parse(out) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
type Item = { id: string; channel: string; title: string; read: boolean };

describe("inbox routes (P6-049)", () => {
  it("lists what arrived, filters by channel, masks a secret title, and keeps the read state", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-inbox-route-"));
    const now = new Date();
    const journal = new Journal(home);
    const hook = journal.append("webhook.received", { hook: "h1", name: `builds ${fakeKey}`, label: { level: "S2" }, body: "x" }, { source: "hook:h1", at: new Date(now.getTime() - 60_000) });
    journal.append("bridge.event", { state: "working" }, { at: now });
    saveCaptureLink(home, "https://example.com/a", undefined, "pc", now);
    const s = await startServer({ home, port: 0, token: "tok", routes: [inboxRoute(home)] });
    try {
      const all = (await call(s.port, "GET", "/api/inbox")).body["items"] as Item[];
      assert.deepEqual(all.map((i) => i.channel), ["capture:pc", "hook:h1"]);
      assert.ok(!JSON.stringify(all).includes(fakeKey), "a secret in a title is masked for the browser");
      assert.deepEqual(((await call(s.port, "GET", "/api/inbox?channel=hook:h1")).body["items"] as Item[]).map((i) => i.id), [`webhook:${hook.id}`]);
      assert.equal((await call(s.port, "POST", "/api/inbox/read", { id: `webhook:${hook.id}`, read: true })).status, 200);
      assert.equal(((await call(s.port, "GET", "/api/inbox")).body["items"] as Item[]).find((i) => i.id === `webhook:${hook.id}`)!.read, true);
      assert.equal((await call(s.port, "POST", "/api/inbox/read", { id: "decision:x", read: true })).status, 400);
      assert.equal((await call(s.port, "POST", "/api/inbox/read", { id: "message:1" })).status, 400);
      assert.equal((await call(s.port, "POST", "/api/inbox", {})).status, 405);
    } finally {
      await s.close();
    }
  });
});
