// P6-144: the routes and the command of the tool search. Fake servers, fake PATH and a fake home: nothing here depends on this PC.
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { Server } from "node:http";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { main } from "../src/cli/main.ts";
import { auditBetween } from "../src/core/audit-read.ts";
import { ProblemLog, useProblemLog } from "../src/core/problem-log.ts";
import { TOOL_SPECS } from "../src/core/tool-signs.ts";
import type { ToolSpec } from "../src/core/tool-signs.ts";
import { readTools } from "../src/core/tool-store.ts";
import { startServer } from "../src/server/http.ts";
import { toolsRoute } from "../src/server/tools-route.ts";

const cleanups: (() => Promise<void> | void)[] = [];
after(async () => { for (const c of cleanups) await c(); useProblemLog(undefined); });
const temp = (): string => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-toolsr-"));
  cleanups.push(() => rmSync(d, { recursive: true, force: true }));
  return d;
};

async function paperclip(answer: number): Promise<number> {
  const server: Server = createServer((q, res) => {
    res.writeHead(q.url === "/api/health" || answer === 200 ? 200 : answer, { "content-type": "application/json" });
    res.end(q.url === "/api/health" ? JSON.stringify({ deploymentMode: "local_trusted" }) : JSON.stringify([{ id: "1", name: "Secret Company Name" }]));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  cleanups.push(() => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }));
  return (server.address() as AddressInfo).port;
}
async function closed(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}
async function specs(paperclipPort: number): Promise<ToolSpec[]> {
  const dead = await closed();
  return TOOL_SPECS.map((s) => ({ ...s, addresses: s.addresses.map((a) => ({ ...a, origin: `http://127.0.0.1:${s.id === "paperclip" ? paperclipPort : dead}` })) }));
}
const env = () => ({ home: temp(), platform: process.platform, env: { PATH: temp() } });

async function setup(paperclipPort: number, connect?: (id: string, address: string) => Promise<void>) {
  const home = temp();
  const s = await startServer({ home, port: 0, token: "tok", routes: [toolsRoute(home, { options: { specs: await specs(paperclipPort), env: env() }, ...(connect === undefined ? {} : { connect }) })] });
  cleanups.push(() => s.close());
  const send = (p: string, body: unknown, o: { origin?: boolean; method?: string } = {}): Promise<{ status: number; json: Record<string, any> }> => new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json" };
    if (o.origin !== false) Object.assign(headers, { origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" });
    const req = request({ host: "127.0.0.1", port: s.port, path: p, method: o.method ?? "POST", headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: out === "" ? {} : (JSON.parse(out) as Record<string, any>) }));
    });
    req.on("error", reject);
    req.end(o.method === "GET" ? undefined : JSON.stringify(body));
  });
  return { home, send };
}

describe("POST /api/tools/*", () => {
  it("search answers every tool; the audit keeps counts only", async () => {
    const { home, send } = await setup(await paperclip(200));
    const r = await send("/api/tools/search", {});
    assert.equal(r.status, 200);
    assert.equal(r.json["tools"].length, TOOL_SPECS.length);
    assert.equal(r.json["tools"].find((t: { id: string }) => t.id === "paperclip").state, "ready");
    const entries = auditBetween(home, new Date(Date.now() - 60_000), new Date(Date.now() + 60_000));
    const e = entries.find((x) => x.action === "tools.search");
    assert.deepEqual(e?.detail, { found: 1, ready: 1 });
    assert.ok(!JSON.stringify(entries).includes("Secret Company"));
  });
  it("a write needs the same origin and the token; a GET is refused", async () => {
    const { send } = await setup(await paperclip(200));
    assert.equal((await send("/api/tools/search", {}, { origin: false })).status, 403);
    assert.equal((await send("/api/tools/search", {}, { method: "GET" })).status, 405);
  });
  it("add by address answers the row; an unknown place is a plain error with a code", async () => {
    const port = await paperclip(200);
    const { send } = await setup(port);
    const ok = await send("/api/tools/add", { address: `http://127.0.0.1:${port}` });
    assert.deepEqual([ok.status, ok.json["tool"].id, ok.json["tool"].detail.count], [200, "paperclip", 1]);
    const no = await send("/api/tools/add", { address: `http://127.0.0.1:${await closed()}` });
    assert.deepEqual([no.status, no.json["code"]], [404, "ZEN-CONN-04"]);
    assert.equal((await send("/api/tools/add", { address: "http://192.168.0.9:3100" })).status, 404);
    assert.equal((await send("/api/tools/add", {})).status, 400);
    assert.equal((await send("/api/tools/add", { address: "x", folder: "y" })).status, 400);
  });
  it("add by folder", async () => {
    const { send } = await setup(await closed());
    const dir = path.join(temp(), ".codex");
    mkdirSync(dir);
    const r = await send("/api/tools/add", { folder: dir });
    assert.deepEqual([r.status, r.json["tool"].id, r.json["tool"].via], [200, "codex-cli", ["folder"]]);
    assert.equal((await send("/api/tools/add", { folder: "relative" })).json["code"], "ZEN-CONN-04");
  });
  it("hide is kept in the home and shows in the next search; add shows it again", async () => {
    const port = await paperclip(200);
    const { home, send } = await setup(port);
    assert.equal((await send("/api/tools/hide", { id: "paperclip", hidden: true })).status, 200);
    assert.deepEqual(readTools(home).hidden, ["paperclip"]);
    const rows = (await send("/api/tools/search", {})).json["tools"];
    assert.equal(rows.find((t: { id: string }) => t.id === "paperclip").hidden, true);
    await send("/api/tools/add", { address: `http://127.0.0.1:${port}` });
    assert.deepEqual(readTools(home).hidden, []);
    assert.equal((await send("/api/tools/hide", { id: "nope", hidden: true })).status, 400);
  });
  it("connect turns the adapter on at the address that answered, saves it, audits ids only", async () => {
    const port = await paperclip(200);
    const calls: string[][] = [];
    const { home, send } = await setup(port, async (id, address) => void calls.push([id, address]));
    const r = await send("/api/tools/connect", { id: "paperclip" });
    assert.deepEqual([r.status, r.json["tool"].connected], [200, true]);
    assert.deepEqual(calls, [["paperclip", `http://127.0.0.1:${port}`]]);
    assert.equal(readTools(home).addresses["paperclip"], `http://127.0.0.1:${port}`);
    assert.ok(auditBetween(home, new Date(Date.now() - 60_000), new Date(Date.now() + 60_000)).some((e) => e.action === "tools.connect" && e.target === "paperclip"));
  });
  it("connect refuses what is not ready: ZEN-CONN-03 is reported and nothing is turned on", async () => {
    const home0 = temp();
    const log = new ProblemLog(home0);
    useProblemLog(log);
    const calls: string[] = [];
    const { send } = await setup(await paperclip(401), async (id) => void calls.push(id));
    const r = await send("/api/tools/connect", { id: "paperclip" });
    assert.deepEqual([r.status, r.json["code"]], [409, "ZEN-CONN-03"]);
    assert.match(r.json["error"], /sign-in/);
    assert.deepEqual(calls, []);
    assert.ok(log.list().some((p) => p.code === "ZEN-CONN-03" && p.part === "paperclip"));
    assert.equal((await send("/api/tools/connect", { id: "gemini-cli" })).json["code"], "ZEN-CONN-03");
    assert.equal((await send("/api/tools/connect", { id: "claude-code" })).status, 400);
  });
  it("a search that fails reports ZEN-CONN-04", async () => {
    const log = new ProblemLog(temp());
    useProblemLog(log);
    const home = temp();
    const specsList = new Proxy([] as ToolSpec[], { get() { throw new Error("boom"); } });
    const s = await startServer({ home, port: 0, token: "tok", routes: [toolsRoute(home, { options: { specs: specsList } })] });
    cleanups.push(() => s.close());
    const status = await new Promise<{ code: number; body: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/tools/search", method: "POST", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" } }, (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => resolve({ code: res.statusCode ?? 0, body: out }));
      });
      req.on("error", reject);
      req.end("{}");
    });
    assert.equal(status.code, 500);
    assert.equal((JSON.parse(status.body) as { code: string }).code, "ZEN-CONN-04");
    assert.ok(log.list().some((p) => p.code === "ZEN-CONN-04"));
  });
});

describe("zenarch tools", () => {
  async function run(argv: string[]) {
    const lines: string[] = [];
    const code = await main(argv, { out: (s) => void lines.push(s), err: (s) => void lines.push(s) });
    return { code, text: lines.join("\n") };
  }
  it("is in the help, and an unknown option is refused", async () => {
    assert.match((await run(["help"])).text, /\n\s+tools\s+Look for the tools/);
    assert.equal((await run(["tools", "--nope"])).code, 2);
  });
  it("the table and the JSON from the same rows (fake places)", async () => {
    const { runTools, toolsTable } = await import("../src/cli/tools.ts");
    const out: string[] = [];
    const port = await paperclip(200);
    const o = { specs: await specs(port), env: env(), connected: () => false };
    assert.equal(await runTools([], { out: (s) => void out.push(s), err: () => undefined }, o), 0);
    assert.match(out[0]!, /^tool\s+found\s+via\s+state\s+detail/);
    assert.match(out[0]!, /Paperclip\s+running\s+address\s+ready\s+http:\/\/127\.0\.0\.1:\d+ \| 1 companies \| Secret Company Name/);
    assert.match(out[0]!, /Gemini CLI\s+absent\s+-\s+absent/);
    const json: string[] = [];
    await runTools(["--json"], { out: (s) => void json.push(s), err: () => undefined }, o);
    const rows = JSON.parse(json[0]!) as { id: string; found: string }[];
    assert.equal(rows.find((r) => r.id === "paperclip")?.found, "running");
    assert.equal(toolsTable(rows as never).split("\n").length, TOOL_SPECS.length + 1);
  });
  it("a search that fails ends with ZEN-CONN-04 and what to type", async () => {
    const { runTools } = await import("../src/cli/tools.ts");
    const err: string[] = [];
    const specsList = new Proxy([] as ToolSpec[], { get() { throw new Error("boom"); } });
    assert.equal(await runTools([], { out: () => undefined, err: (s) => void err.push(s) }, { specs: specsList }), 1);
    assert.match(err[0]!, /^ZEN-CONN-04: .* Type: zenarch tools$/);
  });
});

