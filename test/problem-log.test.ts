// P6-140: the register of open problems, the route, the live event, the 500 answer, the process guards.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { DamagedDocument } from "../src/core/control.ts";
import { ProblemLog, PROBLEMS_FILE, safeWord, MAX_OPEN } from "../src/core/problem-log.ts";
import { guardProcess } from "../src/server/crash-guard.ts";
import type { GuardTarget } from "../src/server/crash-guard.ts";
import { sink } from "../src/server/fault.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { problemsRoute } from "../src/server/problems-route.ts";
import { createStream } from "../src/server/sse.ts";
import { reply } from "../src/server/write.ts";
import { makeTools } from "../src/mcp/tools.ts";
import { useProblemLog } from "../src/core/problem-log.ts";
import { handleMessage } from "../src/mcp/protocol.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tempHome = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-problems-"));
  dirs.push(home);
  return home;
};
const clock = (start = "2026-12-17T10:00:00.000Z") => {
  let t = Date.parse(start);
  return { now: () => new Date(t), tick: (ms: number) => void (t += ms) };
};

describe("the register of open problems (P6-140)", () => {
  it("merges repeats into a count with the first and the last time; newest first", () => {
    const c = clock();
    const lines: string[] = [];
    const log = new ProblemLog(tempHome(), { now: c.now, log: (l) => lines.push(l) });
    assert.deepEqual(log.list(), []);
    assert.equal(log.report("ZEN-DISK-01"), true);
    c.tick(1000);
    log.report("ZEN-CHAT-01", { part: "gateway:local", detail: 502 });
    c.tick(1000);
    log.report("ZEN-DISK-01");
    c.tick(1000);
    log.report("ZEN-DISK-01");
    const [first, second] = log.list();
    assert.deepEqual([first!.code, first!.count, first!.first, first!.last], ["ZEN-DISK-01", 3, "2026-12-17T10:00:00.000Z", "2026-12-17T10:00:03.000Z"]);
    assert.deepEqual([second!.code, second!.part, second!.detail], ["ZEN-CHAT-01", "gateway:local", "502"]);
    assert.equal(first!.sentence.ar.length > 0 && first!.doing.en.length > 0 && first!.level === "weak" && first!.action === "open-health", true);
    assert.equal(lines.filter((l) => l.includes("ZEN-DISK-01")).length, 2, "logged at count 1 and 2, not 3");
  });

  it("refuses an unknown code, and keeps only a safe word or number as part and detail", () => {
    const log = new ProblemLog(tempHome(), { log: () => undefined });
    assert.equal(log.report("ZEN-NOPE-01"), false);
    log.report("ZEN-DOC-02", { part: "C:\\Users\\me\\secret.json", detail: "can't open /home/me/x: EACCES sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" });
    log.report("ZEN-CAP-01", { part: "control:budgets", detail: "ENOSPC" });
    const open = log.list();
    assert.equal(open.find((p) => p.code === "ZEN-DOC-02")!.part, undefined);
    assert.equal(open.find((p) => p.code === "ZEN-DOC-02")!.detail, undefined);
    assert.equal(open.find((p) => p.code === "ZEN-CAP-01")!.detail, "ENOSPC");
    assert.equal(safeWord("a b"), "a b");
    assert.equal(safeWord("line\nbreak"), undefined);
    assert.equal(safeWord({}), undefined);
    assert.equal(safeWord(Number.NaN), undefined);
    assert.equal(safeWord("x".repeat(41)), undefined);
  });

  it("clear closes one part, or every part of a code; seen is undone by a new repeat", () => {
    const c = clock();
    const log = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    log.report("ZEN-PLUG-01", { part: "plugin:a" });
    log.report("ZEN-PLUG-01", { part: "plugin:b" });
    assert.equal(log.clear("ZEN-PLUG-01", "plugin:a"), true);
    assert.deepEqual(log.list().map((p) => p.part), ["plugin:b"]);
    c.tick(1000);
    assert.equal(log.seen("ZEN-PLUG-01", "plugin:b"), true);
    assert.equal(log.list()[0]!.seen, true);
    c.tick(1000);
    log.report("ZEN-PLUG-01", { part: "plugin:b" });
    assert.equal(log.list()[0]!.seen, false);
    assert.equal(log.clear("ZEN-PLUG-01"), true);
    assert.equal(log.clear("ZEN-PLUG-01"), false);
    assert.equal(log.seen("ZEN-PLUG-01"), false);
  });

  it("an open problem survives a restart; a damaged file reads as empty; an info line goes after a day; the list is capped", () => {
    const home = tempHome();
    const c = clock();
    const a = new ProblemLog(home, { now: c.now, log: () => undefined });
    a.report("ZEN-INDEX-01");
    a.report("ZEN-REPAIR-01");
    const file = path.join(home, PROBLEMS_FILE);
    assert.ok(statSync(file).isFile());
    const b = new ProblemLog(home, { now: c.now, log: () => undefined });
    assert.deepEqual(b.list().map((p) => p.code).sort(), ["ZEN-INDEX-01", "ZEN-REPAIR-01"]);
    c.tick(25 * 3600_000);
    assert.deepEqual(b.list().map((p) => p.code), ["ZEN-INDEX-01"]);
    writeFileSync(file, "{not json");
    assert.deepEqual(new ProblemLog(home).list(), []);
    writeFileSync(file, JSON.stringify({ v: 1, open: [{ code: "ZEN-GONE-99", count: 1, first: "x", last: "y" }, { code: "ZEN-DISK-01", count: 2, first: "a", last: "b", part: "a/b\\c", detail: "q" }] }));
    const odd = new ProblemLog(home).list();
    assert.deepEqual(odd.map((p) => [p.code, p.part, p.count]), [["ZEN-DISK-01", undefined, 2]]);
    const many = new ProblemLog(tempHome(), { now: c.now, log: () => undefined });
    for (let i = 0; i < MAX_OPEN + 10; i++) {
      c.tick(1);
      many.report("ZEN-PLUG-01", { part: `plugin:p${i}` });
    }
    assert.equal(many.list().length, MAX_OPEN);
    assert.equal(many.list()[0]!.part, `plugin:p${MAX_OPEN + 9}`);
  });

  it("does no work while nothing is wrong: no file is written, none is read", () => {
    const home = tempHome();
    const log = new ProblemLog(home);
    assert.deepEqual(log.list(), []);
    assert.equal(existsSync(path.join(home, PROBLEMS_FILE)), false);
    assert.equal(log.clear("ZEN-DISK-01"), false);
    assert.equal(existsSync(path.join(home, PROBLEMS_FILE)), false);
  });

  it("the file holds codes and numbers only", () => {
    const home = tempHome();
    const log = new ProblemLog(home, { log: () => undefined });
    log.report("ZEN-CHAT-05", { part: "gateway", detail: "slow" });
    const text = readFileSync(path.join(home, PROBLEMS_FILE), "utf8");
    assert.deepEqual(Object.keys(JSON.parse(text).open[0]).sort(), ["code", "count", "detail", "first", "last", "part"]);
  });

  it("onChange hears each change with the list", () => {
    const heard: number[] = [];
    const log = new ProblemLog(tempHome(), { log: () => undefined, onChange: (o) => heard.push(o.length) });
    log.report("ZEN-DISK-01");
    log.report("ZEN-DISK-02");
    log.clear("ZEN-DISK-01");
    assert.deepEqual(heard, [1, 2, 1]);
    log.onChange = () => { throw new Error("page gone"); };
    assert.doesNotThrow(() => log.report("ZEN-DISK-01"));
  });
});

function call(port: number, method: string, at: string, body?: object): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const h = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
    const req = request({ host: "127.0.0.1", port, method, path: at, headers: h }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

describe("the server side of the register (P6-140)", () => {
  it("GET /api/problems and POST /api/problems/seen; the write path is listed", async () => {
    const home = tempHome();
    const log = new ProblemLog(home, { log: () => undefined });
    const s = await startServer({ home, port: 0, token: "tok", routes: [problemsRoute(log)] });
    try {
      assert.deepEqual(JSON.parse((await call(s.port, "GET", "/api/problems")).text), { v: 1, open: [] });
      log.report("ZEN-TG-01", { part: "telegram" });
      const got = JSON.parse((await call(s.port, "GET", "/api/problems")).text);
      assert.equal(got.open[0].code, "ZEN-TG-01");
      assert.equal(got.open[0].action, "open-settings");
      assert.equal(got.open[0].seen, false);
      assert.ok(WRITE_PATHS.includes("/api/problems/seen"));
      assert.equal((await call(s.port, "POST", "/api/problems/seen", { code: 5 })).status, 400);
      assert.equal((await call(s.port, "POST", "/api/problems/seen", { code: "ZEN-TG-01", part: "other" })).status, 404);
      const seen = await call(s.port, "POST", "/api/problems/seen", { code: "ZEN-TG-01", part: "telegram" });
      assert.equal(seen.status, 200);
      assert.equal(JSON.parse(seen.text).open[0].seen, true);
      assert.equal((await call(s.port, "POST", "/api/problems")).status, 405);
    } finally {
      await s.close();
    }
  });

  it("the live stream sends a `problem` event at connect and at each change, to the PC only", async () => {
    const home = tempHome();
    const log = new ProblemLog(home, { log: () => undefined });
    const stream = createStream(home, { pollMs: 60_000, problems: () => ({ v: 1, open: log.list() }) });
    log.onChange = () => stream.problemsChanged();
    const s = await startServer({ home, port: 0, token: "tok", routes: [stream.route] });
    try {
      const events = await new Promise<string>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { "x-zenarch-token": "tok" } }, (res) => {
          let text = "";
          res.on("data", (c) => {
            text += c;
            if (text.split("event: problem").length > 2) { req.destroy(); resolve(text); }
          });
        });
        req.on("error", (e) => { if ((e as NodeJS.ErrnoException).code !== "ECONNRESET") reject(e); });
        req.end();
        setTimeout(() => log.report("ZEN-CORE-01", { detail: "abcd1234" }), 100);
      });
      const datas = [...events.matchAll(/event: problem\ndata: (.*)\n/g)].map((m) => JSON.parse(m[1]!));
      assert.deepEqual(datas[0], { v: 1, open: [] });
      assert.equal(datas[1].open[0].code, "ZEN-CORE-01");
      assert.equal(datas[1].open[0].detail, "abcd1234");
    } finally {
      stream.close();
      await s.close();
    }
  });

  it("a route that throws answers 500 with { error, code, ref }; the stack is in the log, not in the answer or the register", async () => {
    const home = tempHome();
    const log = new ProblemLog(home, { log: () => undefined });
    useProblemLog(log);
    const lines: string[] = [];
    const was = sink.write;
    sink.write = (l) => void lines.push(l);
    const s = await startServer({
      home, port: 0, token: "tok",
      routes: [(_req, _res, url) => { if (url.pathname === "/boom") throw new Error("secret-path C:/Users/me/x"); return false; }, (_q, res, url) => (url.pathname === "/damaged" ? (() => { throw new DamagedDocument("budgets"); })() : url.pathname === "/four" ? reply(res, 500, { error: "Nothing was changed." }) : false)],
    });
    try {
      const r = await call(s.port, "GET", "/boom");
      const b = JSON.parse(r.text);
      assert.equal(r.status, 500);
      assert.equal(b.code, "ZEN-CORE-02");
      assert.match(b.ref, /^[0-9a-f]{8}$/);
      assert.ok(!r.text.includes("secret-path"));
      assert.ok(lines.some((l) => l.includes(b.ref) && l.includes("secret-path") && l.includes("at ")), "the stack is in the log with the ref");
      assert.equal(log.list().find((p) => p.code === "ZEN-CORE-02")!.detail, b.ref);
      assert.ok(!readFileSync(path.join(home, PROBLEMS_FILE), "utf8").includes("secret-path"));
      const d = JSON.parse((await call(s.port, "GET", "/damaged")).text);
      assert.deepEqual([d.code, /budgets\.json is damaged/.test(d.error)], ["ZEN-DOC-01", true]);
      assert.equal(log.list().find((p) => p.code === "ZEN-DOC-01")!.part, "control:budgets");
      const f = JSON.parse((await call(s.port, "GET", "/four")).text);
      assert.deepEqual([f.error, f.code, typeof f.ref], ["Nothing was changed.", "ZEN-CORE-02", "string"]);
    } finally {
      sink.write = was;
      useProblemLog(undefined);
      await s.close();
    }
  });

  it("a promise nobody listens to is ZEN-CORE-01 and the server goes on; an exception is recorded, then the process ends with 1", () => {
    const home = tempHome();
    const log = new ProblemLog(home, { log: () => undefined });
    useProblemLog(log);
    const lines: string[] = [];
    const was = sink.write;
    sink.write = (l) => void lines.push(l);
    const handlers = new Map<string, (e: unknown) => void>();
    const target: GuardTarget = { on: (n, f) => void handlers.set(n, f), off: (n) => void handlers.delete(n) };
    const exits: number[] = [];
    const off = guardProcess((c) => exits.push(c), target);
    try {
      handlers.get("unhandledRejection")!(new Error("token sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"));
      assert.deepEqual(exits, []);
      assert.equal(log.list()[0]!.code, "ZEN-CORE-01");
      assert.ok(lines[0]!.includes("unhandled-rejection") && !lines[0]!.includes("abcdefghijklmnopqrstuvwxyz0123456789"), "redacted");
      handlers.get("uncaughtException")!(new Error("bad"));
      assert.deepEqual(exits, [1]);
      assert.equal(log.list()[0]!.count, 2);
      handlers.get("unhandledRejection")!("a string");
      off();
      assert.equal(handlers.size, 0);
    } finally {
      sink.write = was;
      useProblemLog(undefined);
    }
  });

  it("the read-only tool zenarch_open_problems answers what is wrong, with no message", () => {
    const home = tempHome();
    new ProblemLog(home, { log: () => undefined }).report("ZEN-INDEX-01");
    const tools = makeTools(home, "9.9.9");
    const tool = tools.tools.find((t) => t.name === "zenarch_open_problems")!;
    assert.equal(tool.annotations?.readOnlyHint, true);
    const reply1 = handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "zenarch_open_problems", arguments: {} } }, tools) as { result: { content: { text: string }[] } };
    const out = JSON.parse(reply1.result.content[0]!.text);
    assert.deepEqual([out.open[0].code, out.open[0].level, out.open[0].count, out.open[0].sentence], ["ZEN-INDEX-01", "broken", 1, "The search index cannot be read."]);
    const none = handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_open_problems", arguments: { x: 1 } } }, tools) as { result?: { isError?: boolean }; error?: unknown };
    assert.ok(none.error !== undefined || none.result?.isError === true, "an unknown argument is refused");
  });
});

