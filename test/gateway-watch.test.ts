import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readKey, readSettings, saveGateway, saveSettings, useGateway } from "../src/core/local-model.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { DOWN_MS, GatewayWatch, UP_MS } from "../src/server/gateway-watch.ts";
import type { Clock, WatchView } from "../src/server/gateway-watch.ts";
import { readAlways, writeAlways } from "../src/server/gateway-switch.ts";
import { startServer } from "../src/server/http.ts";
import { createStream } from "../src/server/sse.ts";
import { fakeGateway, KEY } from "./assistant-fake.ts";
import type { Handler } from "./assistant-fake.ts";

/** A clock that never waits: sleeps return at once and are written down; `after` timers are kept and fired by hand. */
function fakeClock(): Clock & { sleeps: number[]; timers: { ms: number; fn: () => void; live: boolean }[]; at: number } {
  const c = {
    sleeps: [] as number[],
    timers: [] as { ms: number; fn: () => void; live: boolean }[],
    at: Date.parse("2026-12-17T10:00:00.000Z"),
    now: () => c.at,
    sleep: async (ms: number) => { c.sleeps.push(ms); c.at += ms; },
    after: (ms: number, fn: () => void) => { const t = { ms, fn, live: true }; c.timers.push(t); return () => { t.live = false; }; },
  };
  return c;
}

const models = (ids: string[]): Handler => (_p, res) => void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: ids.map((id) => ({ id })) }));
/** A gateway whose answer can be changed while the test runs. */
function switchable(ids: string[]): { handler: Handler; mode: { v: "up" | "down" | "key" } } {
  const mode = { v: "up" as "up" | "down" | "key" };
  return { mode, handler: (p, res, n) => (mode.v === "up" ? models(ids)(p, res, n) : void res.writeHead(mode.v === "key" ? 401 : 500).end()) };
}

function rig(opts: { pages?: number } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "zen-watch-"));
  const clock = fakeClock();
  const changes: WatchView[] = [];
  const audits: { action: string; target: string; detail: unknown }[] = [];
  const pages = { n: opts.pages ?? 1 };
  const watch = new GatewayWatch({ home, clock, pages: () => pages.n, onChange: (v) => changes.push(v), audit: (e) => audits.push(e) });
  return { home, clock, changes, audits, pages, watch, done: () => { watch.stop(); rmSync(home, { recursive: true, force: true }); } };
}

const chatPosts = (g: { posts: { path: string }[] }): number => g.posts.filter((p) => p.path.endsWith("/chat/completions")).length;

test("the watch looks with GET /models only, says up once, and tells nothing when nothing changed", async () => {
  const g = await fakeGateway(models(["m1"]));
  const r = rig();
  try {
    saveGateway(r.home, { name: "A", endpoint: g.url });
    saveSettings(r.home, { enabled: true });
    await r.watch.tick();
    await r.watch.tick();
    assert.equal(r.watch.view().watch?.state, "up");
    assert.equal(r.changes.length, 1);
    assert.equal(g.posts.length, 2);
    assert.ok(g.posts.every((p) => p.path === "/v1/models"));
    assert.equal(chatPosts(g), 0);
    assert.deepEqual(r.clock.sleeps, []);
  } finally {
    r.done();
    await g.close();
  }
});

test("no page, or the local model off: no request at all", async () => {
  const g = await fakeGateway(models(["m1"]));
  const r = rig({ pages: 0 });
  try {
    saveGateway(r.home, { name: "A", endpoint: g.url });
    saveSettings(r.home, { enabled: true });
    await r.watch.tick();
    assert.equal(g.posts.length, 0);
    assert.equal(r.watch.view().watch, null);
    r.pages.n = 1;
    saveSettings(r.home, { enabled: false });
    await r.watch.tick();
    assert.equal(g.posts.length, 0);
  } finally {
    r.done();
    await g.close();
  }
});

test("three retries after 1, 2 and 4 s before it says down", async () => {
  const sw = switchable(["m1"]);
  const g = await fakeGateway(sw.handler);
  const r = rig();
  try {
    saveGateway(r.home, { name: "A", endpoint: g.url });
    saveSettings(r.home, { enabled: true });
    sw.mode.v = "down";
    await r.watch.tick();
    assert.deepEqual(r.clock.sleeps, [1000, 2000, 4000]);
    assert.equal(g.posts.length, 4);
    const down = r.watch.view().watch!;
    assert.deepEqual([down.state, down.code], ["down", "gateway-error"]);
    assert.equal(down.since, "2026-12-17T10:00:07.000Z");
    assert.equal(down.offer, undefined);
    // a gateway that answers on the second try
    sw.mode.v = "up";
    r.clock.sleeps.length = 0;
    await r.watch.tick();
    assert.equal(r.watch.view().watch?.state, "up");
    assert.deepEqual(r.clock.sleeps, []);
  } finally {
    r.done();
    await g.close();
  }
});

test("a gateway that comes back on the second try stays up after one wait", async () => {
  const g = await fakeGateway((p, res, n) => (n <= 1 ? void res.writeHead(500).end() : models(["m1"])(p, res, n)));
  const r = rig();
  try {
    saveGateway(r.home, { name: "A", endpoint: g.url });
    saveSettings(r.home, { enabled: true });
    await r.watch.tick();
    assert.deepEqual(r.clock.sleeps, [1000]);
    assert.equal(r.watch.view().watch?.state, "up");
  } finally {
    r.done();
    await g.close();
  }
});

test("a closed gateway is unreachable; a 401 is needs-key at once, with no retry", async () => {
  const g = await fakeGateway(models(["m1"]));
  const r = rig();
  try {
    const id = saveGateway(r.home, { name: "A", endpoint: g.url });
    saveSettings(r.home, { enabled: true });
    await g.close();
    await r.watch.tick();
    assert.equal(r.watch.view().watch?.code, "unreachable");
    const sw = switchable(["m1"]);
    sw.mode.v = "key";
    const k = await fakeGateway(sw.handler);
    try {
      saveGateway(r.home, { id, name: "A", endpoint: k.url });
      r.clock.sleeps.length = 0;
      await r.watch.tick();
      const w = r.watch.view().watch!;
      assert.deepEqual([w.state, w.code], ["needs-key", "needs-key"]);
      assert.deepEqual(r.clock.sleeps, []);
      saveGateway(r.home, { id, name: "A", endpoint: k.url, key: KEY });
      await r.watch.tick();
      assert.equal(r.watch.view().watch?.code, "key-refused");
      assert.ok(!JSON.stringify(r.changes).includes(KEY));
    } finally {
      await k.close();
    }
  } finally {
    r.done();
  }
});

test("down: another SAVED gateway that answers is offered, nothing switches, and when the first comes back nothing switches either", async () => {
  const a = switchable(["m1"]);
  const ga = await fakeGateway(a.handler);
  const gb = await fakeGateway(models(["auto", "m2"]));
  const r = rig();
  try {
    const ida = saveGateway(r.home, { name: "A", endpoint: ga.url });
    const idb = saveGateway(r.home, { name: "B", endpoint: gb.url });
    useGateway(r.home, ida, "m1");
    saveSettings(r.home, { enabled: true });
    a.mode.v = "down";
    await r.watch.tick();
    const w = r.watch.view().watch!;
    assert.equal(w.state, "down");
    assert.deepEqual(w.offer, { gatewayId: idb, name: "B" });
    assert.equal(w.switched, undefined);
    assert.equal(readSettings(r.home).active, ida);
    assert.equal(r.audits.length, 0);
    a.mode.v = "up";
    await r.watch.tick();
    assert.deepEqual([r.watch.view().watch?.state, r.watch.view().watch?.offer], ["up", undefined]);
    assert.equal(readSettings(r.home).active, ida);
    assert.equal(chatPosts(ga) + chatPosts(gb), 0);
  } finally {
    r.done();
    await ga.close();
    await gb.close();
  }
});

test("no offer when the other saved gateway is down too", async () => {
  const a = switchable(["m1"]);
  const b = switchable(["m2"]);
  const ga = await fakeGateway(a.handler);
  const gb = await fakeGateway(b.handler);
  const r = rig();
  try {
    saveGateway(r.home, { name: "A", endpoint: ga.url });
    saveGateway(r.home, { name: "B", endpoint: gb.url });
    saveSettings(r.home, { enabled: true });
    a.mode.v = "down";
    b.mode.v = "down";
    await r.watch.tick();
    assert.equal(r.watch.view().watch?.offer, undefined);
  } finally {
    r.done();
    await ga.close();
    await gb.close();
  }
});

test("with always saved, it switches by itself and says so in the state and the audit", async () => {
  const a = switchable(["m1"]);
  const ga = await fakeGateway(a.handler);
  const gb = await fakeGateway(models(["auto", "m2"]));
  const r = rig();
  try {
    const ida = saveGateway(r.home, { name: "A", endpoint: ga.url });
    const idb = saveGateway(r.home, { name: "B", endpoint: gb.url, key: KEY });
    useGateway(r.home, ida, "m1");
    saveSettings(r.home, { enabled: true });
    assert.equal(readAlways(r.home), false);
    writeAlways(r.home, true);
    a.mode.v = "down";
    await r.watch.tick();
    const w = r.watch.view().watch!;
    assert.deepEqual([w.state, w.gatewayId, w.switched], ["up", idb, { from: ida, name: "B" }]);
    assert.equal(r.watch.view().always, true);
    assert.deepEqual(readSettings(r.home).active, idb);
    assert.equal(readSettings(r.home).local.model, "", "automatic: B lists its own route");
    assert.equal(r.audits.length, 1);
    assert.deepEqual([r.audits[0]!.action, r.audits[0]!.target], ["assistant.gateway.switch", idb]);
    assert.deepEqual(r.audits[0]!.detail, { from: ida, auto: true, reason: "gateway-error" });
    assert.equal(readKey(r.home, idb), KEY);
    assert.ok(!JSON.stringify(r.audits).includes(KEY) && !JSON.stringify(r.changes).includes(KEY));
    // A comes back: B stays active, nothing moves.
    a.mode.v = "up";
    await r.watch.tick();
    assert.equal(readSettings(r.home).active, idb);
    assert.equal(r.audits.length, 1);
  } finally {
    r.done();
    await ga.close();
    await gb.close();
  }
});

test("a failed chat with unreachable looks at once; another code does not; the timers are 60 s and 20 s", async () => {
  const sw = switchable(["m1"]);
  const g = await fakeGateway(sw.handler);
  const r = rig();
  try {
    saveGateway(r.home, { name: "A", endpoint: g.url });
    saveSettings(r.home, { enabled: true });
    r.watch.start();
    assert.equal(r.clock.timers.at(-1)!.ms, UP_MS);
    r.watch.chatFailed("slow");
    r.watch.chatFailed("key-refused");
    await new Promise((x) => setTimeout(x, 100));
    assert.equal(g.posts.length, 0);
    r.watch.chatFailed("unreachable");
    while (g.posts.length === 0) await new Promise((x) => setTimeout(x, 10));
    while (r.watch.view().watch === null) await new Promise((x) => setTimeout(x, 10));
    sw.mode.v = "down";
    await r.watch.tick();
    const last = r.clock.timers.at(-1)!;
    assert.equal(last.ms, DOWN_MS);
    assert.equal(last.live, true);
    r.watch.stop();
    assert.equal(r.clock.timers.at(-1)!.live, false);
  } finally {
    r.done();
    await g.close();
  }
  // The real timers never keep the process alive.
  const t = (await import("../src/server/gateway-watch.ts")).realClock.after(60_000, () => undefined);
  t();
});

test("the live stream carries the gateway event at connect and at each change, and counts only the PC pages", async () => {
  const g = await fakeGateway(models(["m1"]));
  const home = mkdtempSync(path.join(tmpdir(), "zen-watch-sse-"));
  const watch: GatewayWatch = new GatewayWatch({ home, pages: () => stream.pages(), onChange: () => stream.gatewayChanged() });
  const stream = createStream(home, { pollMs: 60_000, gateway: () => watch.view(), onPage: () => watch.poke() });
  const s = await startServer({ home, port: 0, token: "t", routes: [stream.route] });
  try {
    saveGateway(home, { name: "A", endpoint: g.url });
    saveSettings(home, { enabled: true });
    assert.equal(stream.pages(), 0);
    const seen = await new Promise<string>((resolve, reject) => {
      let buf = "";
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "t" } }, (res) => {
        res.on("data", (c) => { buf += c; if (/event: gateway\ndata: \{"watch":\{"state":"up"/.test(buf)) { req.destroy(); resolve(buf); } });
      });
      req.on("error", reject);
      req.end();
    });
    assert.match(seen, /event: gateway\ndata: \{"watch":null,"always":false\}/, "at connect nothing is known yet");
    assert.match(seen, /"watch":\{"state":"up","gatewayId":"g-[0-9a-f]+","since":"/);
    assert.equal(g.posts.every((p) => p.path === "/v1/models"), true);
  } finally {
    watch.stop();
    stream.close();
    await s.close();
    await g.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("POST /api/assistant/switch: yes makes it active, always is saved and can be turned off, errors are plain", async () => {
  const ga = await fakeGateway(models(["m1"]));
  const gb = await fakeGateway(models(["m2", "m3"]));
  const home = mkdtempSync(path.join(tmpdir(), "zen-switch-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  const post = (body: unknown, p = "/api/assistant/switch"): Promise<{ status: number; json: Record<string, unknown> }> => new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: s.port, path: p, method: "POST", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  try {
    const ida = saveGateway(home, { name: "A", endpoint: ga.url });
    const idb = saveGateway(home, { name: "B", endpoint: gb.url });
    useGateway(home, ida, "m1");
    saveSettings(home, { enabled: true });
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ gatewayId: "nope" })).status, 404);
    assert.equal((await post({ gatewayId: ida })).status, 409);
    const yes = await post({ gatewayId: idb, always: true });
    assert.equal(yes.status, 200);
    assert.equal(yes.json["always"], true);
    assert.equal(readSettings(home).active, idb);
    assert.equal(readSettings(home).local.model, "m2");
    assert.equal(readAlways(home), true);
    assert.equal((await post({ always: false })).json["always"], false);
    assert.equal(readAlways(home), false);
    await gb.close();
    assert.equal((await post({ gatewayId: ida })).status, 200);
    assert.equal((await post({ gatewayId: idb })).status, 409, "a gateway that does not answer is never made active");
    assert.equal(readSettings(home).active, ida);
    const audit = readdirSync(path.join(home, "audit")).map((n) => readFileSync(path.join(home, "audit", n), "utf8")).join("");
    assert.ok(audit.includes("assistant.gateway.switch") && audit.includes("assistant.gateway.always"));
  } finally {
    await s.close();
    await ga.close();
    rmSync(home, { recursive: true, force: true });
  }
});
