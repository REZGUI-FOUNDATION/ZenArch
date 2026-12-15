// Task P4-050: forget from the CLI (dry run without --yes) and from the server (same origin, token, confirm).
import assert from "node:assert/strict";
import { request } from "node:http";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { appendInbox } from "../src/core/chat.ts";
import { runForget } from "../src/cli/forget.ts";
import { forgetRoute } from "../src/server/forget-route.ts";
import { startServer } from "../src/server/http.ts";

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s) } };
}

function post(port: number, headers: Record<string, string>, body: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/sessions/forget", method: "POST", headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end(body);
  });
}

describe("forget a session from the CLI and the server (P4-050)", () => {
  it("CLI: dry run without --yes, forgets with --yes, refuses a bad id", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-forget-cli-"));
    appendInbox(home, "gone", "hello");
    const a = io();
    assert.equal(runForget(["gone", "--home", home], a.io as never), 0);
    assert.match(a.out.join("\n"), /Nothing written/);
    assert.equal(existsSync(path.join(home, "chat", "gone")), true);
    const b = io();
    assert.equal(runForget(["gone", "--yes", "--home", home], b.io as never), 0);
    assert.match(b.out.join("\n"), /Forgot session gone/);
    assert.equal(existsSync(path.join(home, "chat", "gone")), false);
    const c = io();
    assert.equal(runForget(["../etc", "--yes", "--home", home], c.io as never), 2);
    assert.equal(runForget([], io().io as never), 2);
  });

  it("server: needs the token, same origin and confirm: true", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-forget-route-"));
    appendInbox(home, "gone", "hello");
    const s = await startServer({ home, port: 0, token: "tok", routes: [forgetRoute(home)] });
    const ok = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
    try {
      assert.equal(await post(s.port, ok, JSON.stringify({ session: "gone" })), 400, "no confirm");
      assert.equal(await post(s.port, { ...ok, "x-zenarch-token": "bad" }, JSON.stringify({ session: "gone", confirm: true })), 401);
      assert.equal(await post(s.port, { "x-zenarch-token": "tok", "content-type": "application/json" }, JSON.stringify({ session: "gone", confirm: true })), 403);
      assert.equal(await post(s.port, ok, JSON.stringify({ session: "../x", confirm: true })), 400);
      assert.equal(existsSync(path.join(home, "chat", "gone")), true);
      assert.equal(await post(s.port, ok, JSON.stringify({ session: "gone", confirm: true })), 200);
      assert.equal(existsSync(path.join(home, "chat", "gone")), false);
    } finally {
      await s.close();
    }
  });
});
