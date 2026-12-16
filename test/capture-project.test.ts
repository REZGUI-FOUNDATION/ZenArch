// Milestone M6-D, task P6-067: a capture reaches the right project. A link, a second link and a photo come in
// through the capture routes (one from a paired phone); each gets the suggestion the design promises (a host rule,
// else the newest opened folder); the human sorts them, the choice of the human wins over the suggestion, and the
// inbox shows each capture unread until it is sorted. Nothing is fetched; the audit log holds ids, never a link.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { readCapture } from "../src/core/captures.ts";
import { saveFolder } from "../src/core/launch.ts";
import type { Phone } from "../src/core/phones.ts";
import { captureSortRoute } from "../src/server/capture-sort-route.ts";
import { capturesRoute } from "../src/server/captures-route.ts";
import { startServer } from "../src/server/http.ts";
import type { Route } from "../src/server/http.ts";
import { inboxView } from "../src/server/inbox-route.ts";
import { phoneOf } from "../src/server/phone-request.ts";

const dirs: string[] = [];
const temp = (p: string) => {
  const d = mkdtempSync(path.join(tmpdir(), p));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown, raw?: Buffer): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined || raw !== undefined) Object.assign(headers, { "content-type": raw ? "application/octet-stream" : "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let text = "";
      res.on("data", (c: Buffer) => (text += c.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(raw ?? (body === undefined ? undefined : JSON.stringify(body)));
  });
}
const captureItems = (home: string) => inboxView(home, new Date()).items.filter((i) => i.kind === "capture");
const auditText = (h: string) => readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("");
const PID = "11111111-1111-4111-8111-111111111111";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

describe("a capture reaches the right project (M6-D, P6-067)", () => {
  it("rule first, then the newest opened folder, then the human's own pick", async () => {
    const home = temp("zen-capture-project-");
    const docs = path.join(temp("zen-proj-"), "docs");
    const site = path.join(temp("zen-proj-"), "site");
    const other = path.join(temp("zen-proj-"), "other");
    for (const d of [docs, site, other]) mkdirSync(d, { recursive: true });
    saveFolder(home, docs);
    saveFolder(home, site); // the newest opened folder
    const phone: Phone = { id: PID, name: "Ana", paired: "2026-12-16T08:00:00Z" };
    const fromPhone: Route = async (req) => { phoneOf.set(req, phone); return false; };
    const s = await startServer({ home, port: 0, token: "tok", routes: [capturesRoute(home), captureSortRoute(home)] });
    const phoneServer = await startServer({ home, port: 0, token: "tok", routes: [fromPhone, capturesRoute(home), captureSortRoute(home)] });
    try {
      assert.equal((await call(s.port, "POST", "/api/captures/rules", { domain: "example.org", project: docs })).status, 200);
      const ruleLink = (await call(s.port, "POST", "/api/captures", { url: "https://docs.example.org/guide", note: "read later" })).body["capture"] as { id: string };
      const pl = await call(phoneServer.port, "POST", "/api/captures", { url: "https://news.example.net/a" });
      const plainLink = pl.body["capture"] as { id: string; from: string };
      const photo = (await call(phoneServer.port, "POST", "/api/captures?kind=photo&name=shot.png", undefined, PNG)).body["capture"] as { id: string; from: string };
      assert.equal(plainLink.from, `phone:${PID}`);
      assert.equal(photo.from, `phone:${PID}`);

      const before = captureItems(home);
      assert.equal(before.length, 3, "each capture is one inbox item");
      assert.ok(before.every((i) => !i.read && !i.todo), "unsorted captures show unread");
      assert.ok(before.every((i) => !/guide|read later|shot\.png|https?:/.test(i.title)), "the inbox title holds at most the host, never the path, the note or a file name");

      const list = (await call(s.port, "GET", "/api/captures")).body["captures"] as { id: string; suggestion: { project: string; why: string } | null }[];
      const suggestion = (id: string) => list.find((c) => c.id === id)?.suggestion;
      assert.deepEqual(suggestion(ruleLink.id), { project: docs, why: "rule" });
      assert.deepEqual(suggestion(plainLink.id), { project: site, why: "last-opened" });
      assert.deepEqual(suggestion(photo.id), { project: site, why: "last-opened" }, "a file has no host: the newest folder");

      const onPhone = (await call(phoneServer.port, "GET", "/api/captures")).body["captures"] as { suggestion: { project: string } | null }[];
      assert.deepEqual(new Set(onPhone.map((c) => c.suggestion?.project)), new Set(["docs", "site"]), "a phone reads folder names, never a full path (P6-066)");

      // The human takes the suggestions for two and picks another project for the photo; the pick wins.
      await call(s.port, "POST", "/api/captures/sort", { id: ruleLink.id, project: docs });
      await call(phoneServer.port, "POST", "/api/captures/sort", { id: plainLink.id, project: site });
      await call(s.port, "POST", "/api/captures/sort", { id: photo.id, project: other });
      assert.deepEqual([ruleLink.id, plainLink.id, photo.id].map((id) => readCapture(home, id)?.project), [docs, site, other]);
      const after2 = captureItems(home);
      assert.equal(after2.length, 3);
      assert.ok(after2.every((i) => i.read), "a sorted capture leaves the unread group");
      assert.ok(((await call(s.port, "GET", "/api/captures")).body["captures"] as { suggestion: unknown }[]).every((c) => c.suggestion === null), "no suggestion once sorted");

      const log = auditText(home);
      assert.equal((log.match(/"action":"capture.sort"/g) ?? []).length, 3);
      assert.equal(/news\.example|docs\.example|guide|read later/.test(log), false, "the audit log never holds a captured link or note (only the human's own rule domain)");
      assert.equal(log.includes("shot.png"), false, "nor a file name");
      assert.ok(log.includes(`"actor":"human:phone:${PID}"`), "the audit names the phone that sorted");
    } finally {
      await s.close();
      await phoneServer.close();
    }
  });
});
