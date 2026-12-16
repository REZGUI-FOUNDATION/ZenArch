// The safe page (P6-094): the same door as the server, a strict content policy, writes that need everything, and a log
// with no secret in it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { describe, it } from "node:test";

import { cleanLines } from "../src/cli/server-log.ts";
import { CSP, WRITE_PATHS } from "../src/server/guard.ts";
import { SAFE_PATH, safePage, startSafeMode, type SafeMode } from "../src/server/safe-mode.ts";

const TOKEN = "safe-test-token-0123456789abcdefghijk";

async function withSafe(fn: (s: SafeMode, call: (method: string, p: string, over?: Record<string, string | undefined>, body?: unknown) => Promise<{ status: number; headers: Record<string, unknown>; body: string }>) => Promise<void>): Promise<void> {
  const safe = await startSafeMode({ port: 0, token: () => TOKEN, reason: "crashed", log: ["one <b>line</b>"] });
  const call = (method: string, p: string, over: Record<string, string | undefined> = {}, body?: unknown) =>
    new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
      const all = { host: `127.0.0.1:${safe.port}`, "x-zenarch-token": TOKEN, ...(method === "POST" ? { origin: `http://127.0.0.1:${safe.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } : {}), ...over };
      const headers = Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => e[1] !== undefined));
      const req = request({ host: "127.0.0.1", port: safe.port, method, path: p, headers }, (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: out }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  try {
    await fn(safe, call);
  } finally {
    await safe.close();
  }
}

describe("safe mode (P6-094)", () => {
  it("serves the page and its two files behind the checks of the server", async () => {
    await withSafe(async (_s, call) => {
      const page = await call("GET", "/");
      assert.equal(page.status, 503, "the browser keeps no copy of it in place of the cockpit");
      assert.equal(page.headers["content-security-policy"], CSP);
      assert.match(page.body, /one &lt;b&gt;line&lt;\/b&gt;/);
      assert.equal((await call("GET", "/safe.js")).headers["content-type"], "text/javascript; charset=utf-8");
      assert.equal((await call("GET", "/safe.css")).status, 200);
      assert.equal((await call("GET", "/", { "x-zenarch-token": undefined })).status, 401);
      assert.equal((await call("GET", "/", { "x-zenarch-token": undefined, accept: "text/html" })).body.includes("data-action"), false, "no token: the sign-in page only");
      assert.equal((await call("GET", "/", { host: "evil.example" })).status, 421);
      assert.equal((await call("GET", "/", { origin: "http://evil.example" })).status, 403);
      assert.equal((await call("GET", `/?token=${TOKEN}`)).status, 303);
      const api = await call("GET", "/api/sitrep");
      assert.equal(api.status, 503);
      assert.equal((JSON.parse(api.body) as { safeMode: boolean }).safeMode, true);
    });
  });

  it("a button needs POST, the token, the same origin, a known action and a confirm", async () => {
    await withSafe(async (s, call) => {
      let choice: string | undefined;
      void s.choice.then((c) => (choice = c));
      const ok = { action: "retry", confirm: true };
      assert.ok(WRITE_PATHS.includes(SAFE_PATH));
      assert.equal((await call("GET", SAFE_PATH)).status, 503);
      assert.equal((await call("POST", "/api/tasks", {}, ok)).status, 503, "no other write exists here");
      assert.equal((await call("POST", SAFE_PATH, { "x-zenarch-token": "wrong" }, ok)).status, 401);
      assert.equal((await call("POST", SAFE_PATH, { origin: undefined }, ok)).status, 403);
      assert.equal((await call("POST", SAFE_PATH, { "sec-fetch-site": "cross-site" }, ok)).status, 403);
      assert.equal((await call("POST", SAFE_PATH, { "content-type": "text/plain" }, ok)).status, 415);
      assert.equal((await call("POST", SAFE_PATH, {}, { action: "retry" })).status, 400);
      assert.equal((await call("POST", SAFE_PATH, {}, { action: "rm", confirm: true })).status, 400);
      assert.equal(choice, undefined);
      assert.equal((await call("POST", SAFE_PATH, {}, { action: "no-plugins", confirm: true })).status, 202);
      assert.equal(await s.choice, "no-plugins");
    });
  });

  it("the page has no inline code or style, and both languages for every sentence", () => {
    const html = safePage("no-heartbeat", undefined, "2026-12-16T10:00:00.000Z");
    assert.doesNotMatch(html, /<style|style=|\son\w+=|<script(?![^>]*src=)/);
    assert.equal(html.match(/lang="en" dir="ltr"/g)!.length, html.match(/lang="ar" dir="rtl"/g)!.length);
    assert.doesNotMatch(readFileSync("assets/safe-mode/safe.js", "utf8"), /innerHTML|eval\(/);
  });

  it("the log loses secrets, the start token, control characters and the user folder", () => {
    const key = `ghp_${"a1B2".repeat(9)}`;
    const text = `  http://127.0.0.1:3700/?token=${TOKEN}\n\u001b[31mError\u001b[39m: no ${key}\n\n    at C:\\Users\\someone\\x.ts:1\n    at file:///C:/Users/someone/y.ts:2\n${"z".repeat(400)}\n`;
    const lines = cleanLines(text, "C:\\Users\\someone");
    const all = lines.join("\n");
    assert.ok(!all.includes(TOKEN) && !all.includes(key) && !all.includes("someone") && !all.includes("\u001b"));
    assert.equal(lines[0], "  http://127.0.0.1:3700/?token=[REDACTED]");
    assert.match(lines[1]!, /^Error: no \[REDACTED/);
    assert.equal(lines.at(-1)!.length, 303);
  });
});
