import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { startServer } from "../src/server/http.ts";
import { lockView, locksRoute } from "../src/server/locks-route.ts";
import { listLocks, takeLock } from "../src/sensors/locks.mjs";
import { byHolder, parseLocks } from "../ui/src/lib/locks.ts";

function call(port: number, method: string, p: string, body?: unknown): Promise<{ status: number; text: string }> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("locks route: lists names only, releases by id, audits the release", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-locks-route-"));
  const file = path.join(home, "repo", "src", "app.ts");
  takeLock(home, file, "session-a");
  takeLock(home, path.join(home, "repo", "README.md"), "session-b");
  const s = await startServer({ home, port: 0, token: "tok", routes: [locksRoute(home)] });
  try {
    const list = await call(s.port, "GET", "/api/locks");
    assert.equal(list.status, 200);
    assert.ok(!list.text.includes(home), "no full path leaves the server");
    const rows = parseLocks(JSON.parse(list.text));
    assert.deepEqual(rows.map((r) => `${r.folder}/${r.file} ${r.holder}`).sort(), ["repo/README.md session-b", "src/app.ts session-a"]);
    const mine = rows.find((r) => r.file === "app.ts")!;
    assert.equal(mine.id, lockView(listLocks(home).find((l) => l.holder === "session-a")!).id);

    assert.equal((await call(s.port, "POST", "/api/locks/release", { id: "../x" })).status, 400);
    assert.equal((await call(s.port, "POST", "/api/locks/release", { id: "0".repeat(64) })).status, 404);
    assert.equal((await call(s.port, "POST", "/api/locks/release", { id: mine.id })).status, 200);
    assert.deepEqual(listLocks(home).map((l) => l.holder), ["session-b"]);
    assert.equal((await call(s.port, "POST", "/api/locks/release", { id: mine.id })).status, 404, "twice is not found");
    assert.equal((await call(s.port, "POST", "/api/locks", {})).status, 405);

    const auditDir = path.join(home, "audit");
    const lines = readdirSync(auditDir).flatMap((f) => readFileSync(path.join(auditDir, f), "utf8").split("\n")).filter((l) => l.includes("lock.release"));
    assert.equal(lines.length, 1);
    assert.match(lines[0]!, /session-a/);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("UI locks: broken rows dropped, grouped by holder in name order", () => {
  const row = (holder: string, file: string) => ({ id: file, file, folder: "f", holder, taken: "t", until: "u" });
  assert.deepEqual(parseLocks({ locks: [row("a", "x"), { id: 1 }, null] }).length, 1);
  assert.deepEqual(parseLocks("no"), []);
  const g = byHolder([row("b", "z"), row("a", "y"), row("b", "c")]);
  assert.deepEqual(g.map(([h, ls]) => [h, ls.map((l) => l.file)]), [["a", ["y"]], ["b", ["c", "z"]]]);
});
