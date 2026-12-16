import { test } from "node:test";
import assert from "node:assert/strict";
import { CSP, fetchSiteAllowed, hostAllowed, originAllowed, readCookie, refusal, SECURITY_HEADERS, tokenCookie, tokenMatches } from "../src/server/guard.ts";

const P = 3700;
const ok = { method: "GET", host: "127.0.0.1:3700", origin: undefined, fetchSite: undefined };

test("host: only exact loopback names with our port", () => {
  for (const h of ["127.0.0.1:3700", "localhost:3700", "LOCALHOST:3700", "[::1]:3700"]) assert.equal(hostAllowed(h, P), true, h);
  const bad = [undefined, "", "127.0.0.1", "127.0.0.1:3701", "evil.com:3700", "localhost.evil.com:3700", "127.0.0.1.nip.io:3700", "0.0.0.0:3700", "127.0.0.2:3700", "localhost:3700 ", "user@localhost:3700"];
  for (const h of bad) assert.equal(hostAllowed(h, P), false, String(h));
});

test("origin: absent passes; only http + loopback + port otherwise", () => {
  assert.equal(originAllowed(undefined, P), true);
  assert.equal(originAllowed("http://127.0.0.1:3700", P), true);
  assert.equal(originAllowed("http://localhost:3700", P), true);
  for (const o of ["null", "", "https://127.0.0.1:3700", "http://evil.com", "http://127.0.0.1:3701", "http://127.0.0.1:3700.evil.com", "file://"]) {
    assert.equal(originAllowed(o, P), false, o);
  }
});

test("fetch site: cross-site and same-site are refused", () => {
  assert.equal(fetchSiteAllowed(undefined), true);
  assert.equal(fetchSiteAllowed("same-origin"), true);
  assert.equal(fetchSiteAllowed("none"), true);
  assert.equal(fetchSiteAllowed("cross-site"), false);
  assert.equal(fetchSiteAllowed("same-site"), false);
});

test("token: exact match only, empty never matches", () => {
  assert.equal(tokenMatches("abc", "abc"), true);
  for (const g of [undefined, "", "abd", "ab", "abcd", "ABC"]) assert.equal(tokenMatches(g, "abc"), false, String(g));
});

test("cookie: finds our cookie among others, ignores look-alikes", () => {
  assert.equal(readCookie("a=1; zenarch_token=XYZ; b=2", "zenarch_token"), "XYZ");
  assert.equal(readCookie("xzenarch_token=bad", "zenarch_token"), undefined);
  assert.equal(readCookie(undefined, "zenarch_token"), undefined);
  assert.match(tokenCookie("T", 3700), /^zenarch_token_3700=T; HttpOnly; SameSite=Strict; Path=\/; Max-Age=604800$/);
});

test("refusal: rebinding 421, cross-site 403, writes 405, good GET passes", () => {
  assert.equal(refusal(ok, P), undefined);
  assert.equal(refusal({ ...ok, method: "HEAD" }, P), undefined);
  assert.equal(refusal({ ...ok, host: "attacker.example:3700" }, P), 421);
  assert.equal(refusal({ ...ok, origin: "http://evil.com" }, P), 403);
  assert.equal(refusal({ ...ok, fetchSite: "cross-site" }, P), 403);
  for (const m of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", undefined]) assert.equal(refusal({ ...ok, method: m }, P), 405, String(m));
});

test("POST passes only for /api/chat", () => {
  assert.equal(refusal({ ...ok, method: "POST" }, P, "/api/chat"), undefined);
  for (const p of ["/api/chat/x", "/api/assistant/x", "/api/audit", "/", undefined]) assert.equal(refusal({ ...ok, method: "POST" }, P, p), 405, String(p));
  for (const p of ["/api/chat", "/api/chat/local", "/api/chat/open-folder", "/api/chat/launch", "/api/chat/pick-folder", "/api/chat/upload", "/api/chat/uploads/clear", "/api/assistant", "/api/assistant/test", "/api/update/mode", "/api/update/install"]) assert.equal(refusal({ ...ok, method: "POST" }, P, p), undefined, p);
  assert.equal(refusal({ ...ok, method: "POST" }, P, "/api/update"), 405);
  assert.equal(refusal({ ...ok, method: "PUT" }, P, "/api/chat"), 405);
  assert.equal(refusal({ ...ok, method: "POST", origin: "http://evil.com" }, P, "/api/chat"), 403);
});

test("headers: strict CSP with no inline code and no framing", () => {
  assert.doesNotMatch(CSP, /unsafe-inline|unsafe-eval|\*/);
  assert.match(CSP, /default-src 'none'/);
  assert.match(CSP, /frame-ancestors 'none'/);
  assert.equal(SECURITY_HEADERS["x-content-type-options"], "nosniff");
  assert.equal(SECURITY_HEADERS["cache-control"], "no-store");
});
