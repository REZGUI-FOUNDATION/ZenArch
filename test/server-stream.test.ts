import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { writeAnswer } from "../src/core/decisions.ts";
import { Journal } from "../src/core/journal.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";
import { startServer } from "../src/server/http.ts";
import type { Route } from "../src/server/http.ts";
import { phoneOf } from "../src/server/phone-request.ts";
import { Coalescer, createStream } from "../src/server/sse.ts";

test("coalescer: 250 ms after the last poke, never more than 1 s after the first", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let n = 0;
    const c = new Coalescer(() => n++);
    c.poke();
    mock.timers.tick(200);
    c.poke();
    mock.timers.tick(200);
    assert.equal(n, 0, "still busy");
    mock.timers.tick(60);
    assert.equal(n, 1, "quiet for 250 ms");
    for (let i = 0; i < 9; i++) { c.poke(); mock.timers.tick(100); }
    assert.equal(n, 1);
    c.poke();
    mock.timers.tick(100);
    assert.equal(n, 2, "a steady stream still flushes after 1 s");
    c.stop();
  } finally {
    mock.timers.reset();
  }
});

test("coalescer: after a slow flush it rests four times as long, and the last poke is not lost", async () => {
  const at: number[] = [];
  const slow = 100;
  const c = new Coalescer(() => { at.push(performance.now()); while (performance.now() - at.at(-1)! < slow); }, 5, 20);
  c.poke();
  while (at.length === 0) await new Promise((r) => setTimeout(r, 5));
  for (let i = 0; i < 10; i++) { c.poke(); await new Promise((r) => setTimeout(r, 5)); }
  assert.equal(at.length, 1, "resting");
  while (at.length === 1) await new Promise((r) => setTimeout(r, 5));
  assert.ok(at[1]! - at[0]! >= 5 * slow - 20, `${at[1]! - at[0]!} ms between the two`);
  c.stop();
});

test("stream: first report at once, a new journal record arrives with a higher id", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-sse-"));
  const stream = createStream(home, { pollMs: 200 });
  const s = await startServer({ home, port: 0, token: "t", routes: [stream.route] });
  try {
    const ids = await new Promise<number[]>((resolve, reject) => {
      const seen: number[] = [];
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "t" } }, (res) => {
        assert.equal(res.statusCode, 200);
        assert.match(String(res.headers["content-type"]), /text\/event-stream/);
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk;
          for (const m of buf.matchAll(/^id: (\d+)$/gm)) if (!seen.includes(Number(m[1]))) seen.push(Number(m[1]));
          if (seen.length === 1) new Journal(home).append("test.ping", { ok: true });
          if (seen.length >= 2) { req.destroy(); resolve(seen); }
        });
      });
      req.on("error", (e) => (seen.length >= 2 ? undefined : reject(e)));
      req.end();
      setTimeout(() => reject(new Error(`timeout, ids ${seen.join(",")}`)), 5000).unref();
    });
    assert.deepEqual(ids, [1, 2]);
  } finally {
    stream.close();
    await s.close();
  }
});

test("stream: a wanted stop says bye before the end, a plain close does not (P6-111)", async () => {
  for (const wanted of [true, false]) {
    const home = mkdtempSync(path.join(tmpdir(), "zen-sse-bye-"));
    const stream = createStream(home, { pollMs: 60_000 });
    const s = await startServer({ home, port: 0, token: "t", routes: [stream.route] });
    try {
      const text = await new Promise<string>((resolve, reject) => {
        let buf = "";
        const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "t" } }, (res) => {
          res.on("data", (chunk) => {
            buf += chunk;
            if (!buf.endsWith("event: ping\ndata:\n\n")) return;
            if (wanted) stream.bye();
            stream.close();
          });
          res.on("end", () => resolve(buf));
        });
        req.on("error", reject);
        req.end();
      });
      assert.equal(text.endsWith("event: bye\ndata:\n\n"), wanted);
    } finally {
      stream.close();
      await s.close();
      rmSync(home, { recursive: true, force: true });
    }
  }
});

test("stream: the health goes to the PC and never to a phone (P6-109)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-sse-health-"));
  const stream = createStream(home, { pollMs: 60_000, health: () => ({ v: 1 }) });
  const mark: Route = (req) => { if (req.headers["x-test-phone"] !== undefined) phoneOf.set(req, { id: "p1", name: "phone" } as never); return false; };
  const s = await startServer({ home, port: 0, token: "t", routes: [mark, stream.route] });
  const first = (headers: Record<string, string>) => new Promise<string>((resolve, reject) => {
    let buf = "";
    const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "t", ...headers } }, (res) => {
      res.on("data", (chunk) => { buf += chunk; if (buf.includes("event: ping")) { req.destroy(); resolve(buf); } });
    });
    req.on("error", reject);
    req.end();
  });
  try {
    assert.match(await first({}), /event: health/);
    assert.doesNotMatch(await first({ "x-test-phone": "1" }), /event: health/);
  } finally {
    stream.close();
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("stream: a decisions event at connect, then again when a request appears and when it is answered", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-sse-dec-"));
  const stream = createStream(home, { pollMs: 200 });
  const s = await startServer({ home, port: 0, token: "t", routes: [stream.route] });
  const id = "11111111-1111-4111-8111-111111111111";
  const hook = JSON.stringify({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "ls" } });
  try {
    const seen = await new Promise<string[][]>((resolve, reject) => {
      const lists: string[][] = [];
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "t" } }, (res) => {
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk;
          const all = [...buf.matchAll(/^event: decisions\ndata: (.*)$/gm)].map((m) => (JSON.parse(m[1]!) as { pending: { id: string }[] }).pending.map((p) => p.id));
          // A late file watcher may repeat an unchanged list; only changes count.
          const events = all.filter((e, i) => i === 0 || e.join() !== all[i - 1]!.join());
          if (events.length > lists.length) {
            lists.splice(0, lists.length, ...events);
            if (lists.length === 1) writeFileSync(path.join(home, "decisions", "pending", `${id}.json`), JSON.stringify(pendingRequest(hook, id, new Date(), 60_000)));
            if (lists.length === 2) writeAnswer(home, id, "allow", undefined);
            if (lists.length === 3) { req.destroy(); resolve(lists); }
          }
        });
      });
      req.on("error", (e) => (lists.length >= 3 ? undefined : reject(e)));
      req.end();
      setTimeout(() => reject(new Error(`timeout, saw ${JSON.stringify(lists)}`)), 8000).unref();
    });
    assert.deepEqual(seen, [[], [id], []]);
  } finally {
    stream.close();
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
