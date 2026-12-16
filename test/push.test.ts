// Task P6-007: web push with no content (board Q2 A). Everything here runs without a network and without a phone:
// the pure parts (VAPID header, endpoint check, pacing), the opt-in store, the send with a fake post, the routes and
// the service worker handler. What needs a real phone and a real push service stays for P6-010.
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { readFileSync, readdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import { PairingCodes, listPhones, pairPhone, pushTargets, revokePhone, setPush } from "../src/core/phones.ts";
import { PUSH_LABEL, PushPacer, checkEndpoint, sendNeedsYouPush } from "../src/core/push.ts";
import { TOKEN_TTL_S, VAPID_SUBJECT, b64url, ensureVapid, vapidAuthorization } from "../src/core/push-vapid.ts";
import { DESTINATIONS, gate } from "../src/core/sensitivity.ts";
import { PHONE_WRITE_PATHS, PHONE_COOKIE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { PushWatch } from "../src/server/push-watch.ts";
import { phoneRoutes } from "../src/server/serve.ts";
import { isNeedsTap } from "../ui/src/lib/push.ts";

const human = { kind: "human" } as const;
// A fixed time in the past, also for the pairing: the audit log refuses to go back in time, and the routes use the real clock.
const now = new Date("2026-12-16T09:00:00Z");
const GOOD = "https://fcm.googleapis.com/fcm/send/abc123";
const fresh = () => mkdtempSync(path.join(tmpdir(), "zen-push-"));
const pair = (home: string, name = "phone") => {
  const codes = new PairingCodes();
  return pairPhone(home, codes, { code: codes.create(home, human, now).code, name }, now);
};
const auditText = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("VAPID (RFC 8292), made on this PC with node:crypto", () => {
  it("makes the key once, keeps the private half owner-only, and signs a token a push service can verify", () => {
    const home = fresh();
    const a = ensureVapid(home);
    const b = ensureVapid(home);
    assert.equal(a.publicKey, b.publicKey, "the same key on the next start");
    assert.equal(Buffer.from(a.publicKey, "base64url").length, 65, "an uncompressed P-256 point");
    if (process.platform !== "win32") assert.equal(statSync(path.join(home, "push", "vapid.json")).mode & 0o077, 0);
    const header = vapidAuthorization(GOOD, a, now);
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+),k=([\w-]+)$/.exec(header);
    assert.ok(m, header);
    const claims = JSON.parse(Buffer.from(m![2]!, "base64url").toString("utf8")) as { aud: string; exp: number; sub: string };
    assert.deepEqual([claims.aud, claims.sub], ["https://fcm.googleapis.com", VAPID_SUBJECT]);
    assert.equal(claims.exp, Math.floor(now.getTime() / 1000) + TOKEN_TTL_S);
    assert.ok(TOKEN_TTL_S <= 24 * 3600);
    const raw = Buffer.from(m![4]!, "base64url");
    const pub = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64url(raw.subarray(1, 33)), y: b64url(raw.subarray(33)) }, format: "jwk" });
    assert.ok(verify("sha256", Buffer.from(`${m![1]}.${m![2]}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(m![3]!, "base64url")), "the signature verifies with the public key in the header");
  });

  it("a damaged key file is replaced, not a crash", () => {
    const home = fresh();
    const a = ensureVapid(home);
    writeFileSync(path.join(home, "push", "vapid.json"), "{ nope");
    const b = ensureVapid(home);
    assert.notEqual(b.publicKey, a.publicKey);
    assert.equal(ensureVapid(home).publicKey, b.publicKey, "and the new one is kept");
  });
});

describe("the endpoint a phone gives is called by this PC, so it is checked", () => {
  it("accepts an https address of a push service and refuses everything else", () => {
    assert.equal(checkEndpoint(GOOD), GOOD);
    assert.ok(checkEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"));
    for (const bad of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://192.168.1.5/x", "https://[::1]/x", "https://localhost/x", "https://printer.local/x", "https://nas.internal/x", "https://intranet/x", "https://fcm.googleapis.com:8443/x", "https://user:pw@fcm.googleapis.com/x", "ftp://x.example.com", "not a url", "", 5, null, `https://example.com/${"a".repeat(2100)}`]) assert.equal(checkEndpoint(bad), undefined, String(bad).slice(0, 40));
  });
});

describe("opt-in is per phone and dies with the phone", () => {
  it("a live phone opts in and out; the endpoint is kept server side only; revoking drops it; audit has no endpoint", () => {
    const home = fresh();
    const { phone } = pair(home);
    assert.equal(listPhones(home)[0]?.push, undefined);
    setPush(home, phone.id, GOOD, now);
    assert.equal(listPhones(home)[0]?.push, true);
    assert.deepEqual(pushTargets(home), [{ id: phone.id, endpoint: GOOD }]);
    assert.ok(!JSON.stringify(listPhones(home)).includes("fcm"), "the screen never sees the endpoint");
    setPush(home, phone.id, undefined, now);
    assert.deepEqual(pushTargets(home), []);
    setPush(home, phone.id, GOOD, now);
    revokePhone(home, human, phone.id, now);
    assert.deepEqual(pushTargets(home), []);
    assert.throws(() => setPush(home, phone.id, GOOD, now), /revoked/);
    const log = auditText(home);
    assert.match(log, /push\.optin/);
    assert.match(log, /push\.optout/);
    assert.ok(!log.includes("fcm.googleapis"), "no endpoint in the audit");
  });
});

describe("the send: empty, gated, audited", () => {
  it("the push destination has the ceiling S0 and what it carries is labelled S0", () => {
    assert.equal(DESTINATIONS["push"]?.ceiling, "S0");
    assert.equal(gate(PUSH_LABEL, DESTINATIONS["push"]!).action, "send");
    assert.equal(gate({ level: "S1", reason: "x" }, DESTINATIONS["push"]!).action, "hold");
  });

  it("posts no body to each opted-in phone with the VAPID header, audits counts only, drops a gone endpoint", async () => {
    const home = fresh();
    const a = pair(home, "a");
    const b = pair(home, "b");
    const c = pair(home, "c");
    setPush(home, a.phone.id, `${GOOD}/a`, now);
    setPush(home, b.phone.id, `${GOOD}/b`, now);
    setPush(home, c.phone.id, `${GOOD}/c`, now);
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const post = async (url: string, headers: Record<string, string>) => { seen.push({ url, headers }); return url.endsWith("/b") ? 410 : url.endsWith("/c") ? 500 : 201; };
    const r = await sendNeedsYouPush(home, now, post);
    assert.deepEqual(r, { sent: 1, gone: 1, failed: 1, held: false });
    assert.equal(seen.length, 3);
    assert.ok(seen.every((s) => /^vapid t=.+,k=.+$/.test(s.headers["authorization"] ?? "") && s.headers["ttl"] === "3600"));
    assert.deepEqual(pushTargets(home).map((t) => t.id).sort(), [a.phone.id, c.phone.id].sort(), "the gone endpoint is dropped");
    const log = auditText(home);
    assert.match(log, /"action":"push\.sent".*"detail":\{"phones":3,"sent":1,"gone":1,"failed":1\}/);
    assert.match(log, /push\.gone/);
    assert.ok(!log.includes("fcm.googleapis"));
  });

  it("nothing opted in means nothing sent and nothing audited; an unsafe stored endpoint is not called", async () => {
    const home = fresh();
    let calls = 0;
    const post = async () => { calls++; return 201; };
    assert.deepEqual(await sendNeedsYouPush(home, now, post), { sent: 0, gone: 0, failed: 0, held: false });
    const { phone } = pair(home);
    setPush(home, phone.id, "https://127.0.0.1/x", now);
    assert.equal((await sendNeedsYouPush(home, now, post)).failed, 1);
    assert.equal(calls, 0);
  });
});

describe("when a push goes out", () => {
  it("only when the count grew, not twice within the gap, and again after the count fell", () => {
    const p = new PushPacer(60_000);
    assert.equal(p.due(0, 0), false);
    assert.equal(p.due(1, 0), true);
    p.sent(1, 0);
    assert.equal(p.due(1, 120_000), false, "no growth");
    assert.equal(p.due(2, 30_000), false, "growth inside the gap waits");
    assert.equal(p.due(2, 61_000), true, "and goes once the gap is over");
    p.sent(2, 61_000);
    assert.equal(p.due(0, 200_000), false);
    assert.equal(p.due(1, 200_000), true, "after the count fell, a new item is news again");
  });

  it("the watch does nothing with no opted-in phone, and sends once when the count grows", async () => {
    const home = fresh();
    let count = 1;
    const sent: string[] = [];
    let t = now.getTime();
    const watch = new PushWatch(home, { count: () => count, post: async (url) => { sent.push(url); return 201; }, now: () => new Date(t) });
    assert.equal(await watch.tick(), false);
    const { phone } = pair(home);
    setPush(home, phone.id, GOOD, now);
    assert.equal(await watch.tick(), true);
    assert.equal(sent.length, 1);
    t += 5000;
    assert.equal(await watch.tick(), false, "same count");
    count = 2;
    t += 70_000;
    assert.equal(await watch.tick(), true);
    assert.equal(sent.length, 2);
  });
});

describe("the routes: a paired phone only, and the key is public", () => {
  it("is a phone write path, and the phone listener opts in and out through it", async () => {
    assert.ok(PHONE_WRITE_PATHS.includes("/api/push"));
    const home = fresh();
    const { token, phone } = pair(home);
    const listener = await startPhoneListener({ home, address: "192.168.1.20", port: 0, bind: "127.0.0.1", routes: phoneRoutes(home, mkdtempSync(path.join(tmpdir(), "zen-push-ui-"))) });
    const host = phoneHost("192.168.1.20", listener.port);
    const call = (method: string, p: string, body?: unknown) => new Promise<{ status: number; text: string }>((resolve, reject) => {
      const headers = { host, cookie: `${PHONE_COOKIE}=${token}`, origin: `http://${host}`, "content-type": "application/json" };
      const req = request({ host: "127.0.0.1", port: listener.port, path: p, method, headers }, (res) => { let out = ""; res.on("data", (c) => (out += c)); res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out })); });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
    try {
      const key = JSON.parse((await call("GET", "/api/push/key")).text) as { key: string };
      assert.equal(key.key, ensureVapid(home).publicKey);
      assert.equal((await call("POST", "/api/push", { endpoint: "https://127.0.0.1/x" })).status, 400);
      assert.equal((await call("POST", "/api/push", { endpoint: "http://fcm.googleapis.com/x" })).status, 400);
      const on = await call("POST", "/api/push", { endpoint: GOOD });
      assert.deepEqual([on.status, JSON.parse(on.text)], [200, { push: true }]);
      assert.deepEqual(pushTargets(home), [{ id: phone.id, endpoint: GOOD }]);
      assert.ok(!on.text.includes("fcm"), "the endpoint never goes back to a browser");
      const off = await call("POST", "/api/push", { off: true });
      assert.deepEqual(JSON.parse(off.text), { push: false });
      assert.deepEqual(pushTargets(home), []);
    } finally {
      await listener.close();
    }
  });
});

describe("the service worker shows a fixed notification and asks the cockpit for the count", () => {
  type Handler = (event: Record<string, unknown>) => void;
  const load = (answer: () => Promise<Response>) => {
    const handlers: Record<string, Handler> = {};
    const shown: { title: string; options: Record<string, unknown> }[] = [];
    const fetched: string[] = [];
    const clients = { log: [] as string[], open: [] as object[], matchAll: async () => clients.open, openWindow: async (u: string) => void clients.log.push(`open ${u}`) };
    const self = { clients, location: { origin: "https://pc.example" }, skipWaiting: () => undefined, addEventListener: (t: string, f: Handler) => (handlers[t] = f), registration: { showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }) } };
    runInNewContext(readFileSync(new URL("../ui/public/sw.js", import.meta.url), "utf8"), { self, caches: {}, URL, Response, Promise, Set, Array, String, fetch: (u: string) => { fetched.push(u); return answer(); } });
    return { handlers, shown, fetched, clients };
  };
  const push = async (handlers: Record<string, Handler>) => { const waits: Promise<unknown>[] = []; handlers["push"]?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) }); await Promise.all(waits); };

  it("shows 'ZenArch needs you' with the count from the cockpit, one notification that replaces the last", async () => {
    const report = { needsYou: [{ session: "a", reason: "permission" }, { session: "b", reason: "input" }], decisions: [{ session: "a" }] };
    const { handlers, shown, fetched } = load(async () => new Response(JSON.stringify(report), { status: 200 }));
    await push(handlers);
    assert.deepEqual(fetched, ["/api/sitrep"]);
    assert.equal(shown[0]?.title, "ZenArch needs you");
    assert.equal(shown[0]?.options["body"], "2", "a held request and its session count once");
    assert.equal(shown[0]?.options["tag"], "zenarch-needs-you");
  });

  it("still shows the fixed words when the cockpit cannot be reached", async () => {
    const { handlers, shown } = load(async () => { throw new TypeError("offline"); });
    await push(handlers);
    assert.deepEqual([shown[0]?.title, shown[0]?.options["body"]], ["ZenArch needs you", ""]);
  });

  it("a tap brings the open page to the front and sends it to Needs you; with no page it opens one there (P6-120)", async () => {
    const { handlers, clients } = load(async () => new Response("{}"));
    const tap = async () => { const waits: Promise<unknown>[] = []; handlers["notificationclick"]?.({ notification: { close: () => undefined }, waitUntil: (p: Promise<unknown>) => waits.push(p) }); await Promise.all(waits); };
    await tap();
    assert.deepEqual(clients.log, ["open /#needs"]);
    clients.open.push({ postMessage: (m: unknown) => clients.log.push(isNeedsTap(m) ? "needs" : "?"), focus: async () => clients.log.push("focus") });
    await tap();
    assert.deepEqual(clients.log, ["open /#needs", "needs", "focus"]);
    assert.equal(isNeedsTap({ other: 1 }), false);
  });

  it("a push carries no data: the handler never reads event.data", async () => {
    const src = readFileSync(new URL("../ui/public/sw.js", import.meta.url), "utf8");
    assert.ok(!/event\.data/.test(src));
  });
});
