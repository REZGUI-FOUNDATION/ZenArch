import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { writeLink } from "../src/core/chat.ts";
import { auditView } from "../src/server/audit-route.ts";
import { chatRoute } from "../src/server/chat-route.ts";
import { folderRoute, openerCommand, OPEN_FOLDER_PATH } from "../src/server/folder-route.ts";
import { startServer } from "../src/server/http.ts";

type Res = { status: number; body: string };
function call(port: number, method: string, p: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

test("openerCommand picks the file manager per platform, folder as one argument", () => {
  assert.deepEqual(openerCommand("win32", "C:\\a b"), ["explorer.exe", ["C:\\a b"]]);
  assert.deepEqual(openerCommand("darwin", "/a b"), ["open", ["/a b"]]);
  assert.deepEqual(openerCommand("linux", "/a b"), ["xdg-open", ["/a b"]]);
});

test("open-folder opens only a live session's cwd, audited, and GET chat shows the cwd", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-folder-"));
  const work = mkdtempSync(path.join(tmpdir(), "zen-work-"));
  const opened: string[] = [];
  const s = await startServer({ home, port: 0, token: "tok", routes: [chatRoute(home), folderRoute(home, (d) => opened.push(d))] });
  const base = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
  const post = (b: unknown, h: Record<string, string> = base): Promise<Res> => call(s.port, "POST", OPEN_FOLDER_PATH, h, JSON.stringify(b));
  try {
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: work, startedAt: new Date().toISOString() });
    writeLink(home, { sessionId: "rel", pid: process.pid, cwd: "relative/dir", startedAt: new Date().toISOString() });
    writeLink(home, { sessionId: "gone", pid: process.pid, cwd: path.join(work, "missing"), startedAt: new Date().toISOString() });
    const g = JSON.parse((await call(s.port, "GET", "/api/chat?session=s1", { "x-zenarch-token": "tok" })).body);
    assert.equal(g.cwd, work);
    assert.equal(g.branch, null, "not a git folder");
    mkdirSync(path.join(work, ".git"));
    writeFileSync(path.join(work, ".git", "HEAD"), "ref: refs/heads/main\n");
    assert.equal(JSON.parse((await call(s.port, "GET", "/api/chat?session=s1", { "x-zenarch-token": "tok" })).body).branch, "main"); // P1-036
    assert.equal(JSON.parse((await call(s.port, "GET", "/api/chat?session=none", { "x-zenarch-token": "tok" })).body).cwd, null);
    assert.equal((await post({ session: "s1" })).status, 200);
    assert.deepEqual(opened, [work]);
    assert.equal((await post({ session: "none" })).status, 404);
    assert.equal((await post({ session: "rel" })).status, 404);
    assert.equal((await post({ session: "gone" })).status, 404);
    assert.equal((await post({ session: "../x" })).status, 400);
    assert.equal((await post({ path: work })).status, 400);
    const { origin: _o, ...noOrigin } = base;
    assert.equal((await post({ session: "s1" }, noOrigin)).status, 403);
    const { "x-zenarch-token": _t, ...noToken } = base;
    assert.equal((await post({ session: "s1" }, noToken)).status, 401);
    assert.equal((await call(s.port, "GET", OPEN_FOLDER_PATH, { "x-zenarch-token": "tok" })).status, 405);
    assert.deepEqual(opened, [work]);
    const entries = auditView(home).entries.filter((e) => e.action === "chat.open-folder");
    assert.equal(entries.length, 1);
    assert.equal(entries[0]!.target, "s1");
    assert.ok(!JSON.stringify(entries).includes(work));
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});
