import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Journal } from "../src/core/journal.ts";
import { startServer } from "../src/server/http.ts";
import { aboutView, reportRoute } from "../src/server/report-route.ts";

async function withServer(fn: (base: string, home: string) => Promise<void>): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-report-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [reportRoute(home)] });
  try {
    await fn(`http://127.0.0.1:${s.port}`, home);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
}
const auth = { headers: { "x-zenarch-token": "tok" } };

test("/api/report.md needs the token and returns Markdown", () =>
  withServer(async (base, home) => {
    new Journal(home).append("hook.stop", { session_id: "abcdef123456", cwd: "/work/p1", hook_event_name: "Stop" }, { source: "claude-code" });
    assert.equal((await fetch(`${base}/api/report.md`)).status, 401);
    const ok = await fetch(`${base}/api/report.md`, auth);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("content-type") ?? "", /^text\/markdown; charset=utf-8/);
    assert.match(await ok.text(), /^#/);
  }));

test("/api/about needs the token and gives only version, os and node", () =>
  withServer(async (base) => {
    assert.equal((await fetch(`${base}/api/about`)).status, 401);
    const ok = await fetch(`${base}/api/about`, auth);
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as Record<string, string>;
    assert.deepEqual(Object.keys(body).sort(), ["node", "os", "version"]);
    assert.deepEqual(body, aboutView());
    assert.equal(body["node"], process.versions.node);
    assert.match(body["version"]!, /^\d+\.\d+\.\d+/);
    assert.ok(body["os"]!.startsWith(process.platform));
  }));

test("other paths fall through", () =>
  withServer(async (base) => {
    assert.equal((await fetch(`${base}/api/nope`, auth)).status, 404);
  }));
