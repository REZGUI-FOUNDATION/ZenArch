import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { route } from "../src/core/attention.ts";
import { checkQuiet, DEFAULT_QUIET, isQuiet, quietEnd, readQuiet, routeAt, setQuiet } from "../src/core/quiet-hours.ts";
import { attentionRoute } from "../src/server/attention-route.ts";
import { startServer } from "../src/server/http.ts";

const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m);
const night = { on: true, from: "22:00", to: "07:00", passes: "critical" } as const;

test("quiet hours are off until set, and hold across midnight", () => {
  assert.equal(isQuiet(DEFAULT_QUIET, at(23)), false);
  assert.deepEqual([21, 22, 0, 6, 7, 12].map((h) => isQuiet(night, at(h))), [false, true, true, true, false, false]);
  const day = { ...night, from: "13:00", to: "14:30" };
  assert.deepEqual([at(12, 59), at(13), at(14, 29), at(14, 30)].map((d) => isQuiet(day, d)), [false, true, true, false]);
});

test("only the chosen level and above pass; critical always passes", () => {
  assert.equal(routeAt(night, "critical", at(23)), "now");
  assert.equal(routeAt(night, "decision", at(23)), "digest");
  assert.equal(routeAt(night, "decision", at(12)), "now");
  assert.equal(routeAt({ ...night, passes: "decision" }, "decision", at(23)), "now");
  assert.equal(routeAt({ ...night, passes: "decision" }, "important", at(23)), "digest");
  assert.equal(route("critical", true, "important"), "now");
});

test("the digest comes when the quiet hours end", () => {
  assert.deepEqual(quietEnd(night, at(23)), new Date(2026, 11, 16, 7, 0));
  assert.deepEqual(quietEnd(night, at(3)), at(7));
  assert.equal(quietEnd(night, at(12)), undefined);
});

test("settings are checked, and only the human changes them", () => {
  for (const bad of [null, { ...night, on: "yes" }, { ...night, from: "24:00" }, { ...night, to: "7:00" }, { ...night, to: "22:00" }, { ...night, passes: "info" }]) assert.equal(checkQuiet(bad).ok, false);
  const home = mkdtempSync(path.join(tmpdir(), "zen-quiet-"));
  try {
    assert.deepEqual(readQuiet(home), DEFAULT_QUIET);
    assert.throws(() => setQuiet(home, { kind: "agent", id: "a" } as never, night), /only the human/);
    assert.deepEqual(setQuiet(home, { kind: "human" }, night).to, night);
    assert.deepEqual(readQuiet(home), night);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

function call(port: number, method: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/attention/quiet", method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => { let json: Record<string, unknown> = {}; try { json = JSON.parse(out) as Record<string, unknown>; } catch { /* a plain-text answer */ } resolve({ status: res.statusCode ?? 0, json }); });
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("GET and POST /api/attention/quiet: checked, audited once per change", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-quiet-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [attentionRoute(home)] });
  try {
    assert.deepEqual((await call(s.port, "GET")).json, { ...DEFAULT_QUIET, levels: ["critical", "decision", "important"] });
    assert.equal((await call(s.port, "POST", night)).json["on"], true);
    assert.equal((await call(s.port, "POST", night)).status, 200, "the same value is no change");
    const bad = await call(s.port, "POST", { ...night, passes: "background" });
    assert.equal(bad.status, 400);
    assert.match(String(bad.json["error"]), /passes/);
    assert.equal((await call(s.port, "PUT", night)).status, 405);
    assert.deepEqual(readQuiet(home), night);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.split('"action":"attention.quiet.change"').length - 1, 1);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
