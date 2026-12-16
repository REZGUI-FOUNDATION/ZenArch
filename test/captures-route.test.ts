// Task P6-064: the capture routes.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { capturesRoute } from "../src/server/captures-route.ts";
import { startServer } from "../src/server/http.ts";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
type Res = { status: number; disposition: string; type: string; raw: Buffer; body: Record<string, unknown> };
function call(port: number, method: string, p: string, type?: string, body?: Buffer | string): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (type !== undefined) Object.assign(headers, { "content-type": type, origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        const text = raw.toString("utf8");
        resolve({ disposition: String(res.headers["content-disposition"]), status: res.statusCode ?? 0, type: String(res.headers["content-type"]), raw, body: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {} });
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

describe("capture routes (P6-064)", () => {
  it("keeps a photo and a link from the PC, lists them, serves the photo, and audits without names", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-captures-route-"));
    const s = await startServer({ home, port: 0, token: "tok", routes: [capturesRoute(home)] });
    try {
      const photo = await call(s.port, "POST", "/api/captures?kind=photo&name=whiteboard.png", "application/octet-stream", png);
      assert.equal(photo.status, 201);
      const id = (photo.body["capture"] as { id: string; from: string; label: { level: string } }).id;
      assert.equal((photo.body["capture"] as { from: string }).from, "pc");
      const link = await call(s.port, "POST", "/api/captures", "application/json", JSON.stringify({ url: "https://example.com/read", note: "later" }));
      assert.equal(link.status, 201);
      assert.equal(((await call(s.port, "GET", "/api/captures")).body["captures"] as unknown[]).length, 2);
      const file = await call(s.port, "GET", `/api/captures/${id}`);
      assert.deepEqual([file.status, file.type, file.raw.equals(png), file.disposition], [200, "image/png", true, "inline"]);
      const voice = await call(s.port, "POST", "/api/captures?kind=voice&name=my%20note.mp3", "application/octet-stream", Buffer.from("ID3 x"));
      assert.match((await call(s.port, "GET", `/api/captures/${(voice.body["capture"] as { id: string }).id}`)).disposition, /^attachment; filename="[\w.-]+\.mp3"$/, "only a picture opens in the browser (P6-122)");
      assert.equal((await call(s.port, "GET", `/api/captures/${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}`)).status, 404);
      assert.equal((await call(s.port, "POST", "/api/captures?kind=photo&name=x.png", "application/octet-stream", Buffer.from("not a png"))).status, 415);
      assert.equal((await call(s.port, "POST", "/api/captures?kind=link&name=x", "application/octet-stream", png)).status, 400);
      assert.equal((await call(s.port, "POST", "/api/captures", "text/plain", "x")).status, 415);
      const bad = await call(s.port, "POST", "/api/captures", "application/json", JSON.stringify({ url: "ftp://x" }));
      assert.deepEqual([bad.status, bad.body["code"]], [400, "capture-link"]);
    } finally {
      await s.close();
    }
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal((audit.match(/"capture.add"/g) ?? []).length, 3);
    assert.ok(!audit.includes("whiteboard") && !audit.includes("https:") && !audit.includes("later"));
  });
});
