import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { listPending, parsePending } from "../src/core/decisions.ts";
import { decisionsRoute } from "../src/server/decisions-route.ts";
import { startServer } from "../src/server/http.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";
const T0 = new Date("2026-12-15T03:00:00Z");
const hook = (over: object = {}) => JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", cwd: "/w", tool_name: "Bash", tool_input: { command: "ls" }, ...over });

function withHome(fn: (home: string, put: (id: string, body: string, dir?: string) => void) => Promise<void> | void): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-decisions-"));
  const put = (id: string, body: string, dir = "pending") => {
    mkdirSync(path.join(home, "decisions", dir), { recursive: true });
    writeFileSync(path.join(home, "decisions", dir, `${id}.json`), body);
  };
  return Promise.resolve(fn(home, put)).finally(() => rmSync(home, { recursive: true, force: true }));
}

test("no decisions folder: nothing pending", () => withHome((home) => assert.deepEqual(listPending(home, T0), [])));

test("a record written by the hook parses back; wrong shapes and wrong ids are refused", () => {
  const rec = pendingRequest(hook(), A, T0, 25_000)!;
  assert.deepEqual(parsePending(JSON.stringify(rec), A), { id: A, ts: rec.ts, expires: rec.expires, tool_name: "Bash", tool_input: { command: "ls" }, session_id: "s1", cwd: "/w" });
  assert.equal(parsePending(JSON.stringify(rec), B), undefined);
  assert.equal(parsePending("not json", A), undefined);
  assert.equal(parsePending(JSON.stringify({ ...rec, v: 2 }), A), undefined);
  assert.equal(parsePending(JSON.stringify({ ...rec, expires: "soon" }), A), undefined);
  assert.equal(parsePending("[]", A), undefined);
});

test("oldest first; expired, answered, malformed and stray files hidden", () =>
  withHome((home, put) => {
    put(B, JSON.stringify(pendingRequest(hook({ tool_name: "Write" }), B, new Date(T0.getTime() - 5_000), 25_000)));
    put(A, JSON.stringify(pendingRequest(hook(), A, new Date(T0.getTime() - 1_000), 25_000)));
    put(C, JSON.stringify(pendingRequest(hook(), C, new Date(T0.getTime() - 30_000), 25_000))); // expired
    put(D, JSON.stringify(pendingRequest(hook(), D, T0, 25_000)));
    put(D, JSON.stringify({ behavior: "allow" }), "answers"); // already answered
    put("not-an-id", JSON.stringify(pendingRequest(hook(), "not-an-id", T0, 25_000)));
    put("55555555-5555-4555-8555-555555555555", "{broken");
    assert.deepEqual(listPending(home, T0).map((p) => [p.id, p.tool_name]), [[B, "Write"], [A, "Bash"]]);
  }));

test("GET /api/decisions needs the token and lists the pending requests", () =>
  withHome(async (home, put) => {
    put(A, JSON.stringify(pendingRequest(hook(), A, T0, 25_000)));
    const s = await startServer({ home, port: 0, token: "tok", routes: [decisionsRoute(home, () => T0)] });
    const get = (headers: Record<string, string>) =>
      new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: s.port, path: "/api/decisions", headers }, (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
        });
        req.on("error", reject);
        req.end();
      });
    try {
      assert.equal((await get({})).status, 401);
      const ok = await get({ "x-zenarch-token": "tok" });
      assert.equal(ok.status, 200);
      assert.deepEqual(JSON.parse(ok.body).pending.map((p: { id: string }) => p.id), [A]);
    } finally {
      await s.close();
    }
  }));
