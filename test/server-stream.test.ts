import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Journal } from "../src/core/journal.ts";
import { startServer } from "../src/server/http.ts";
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
