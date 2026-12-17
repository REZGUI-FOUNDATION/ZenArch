// P6-144: find the tools already on this computer. Fake servers on free ports, a fake PATH and a fake home in a temp
// folder: nothing here depends on what is installed on this PC.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { loadCatalog } from "../src/adapters/catalog.ts";
import type { Env } from "../src/adapters/claude-code/discover.ts";
import { checkAddress, checkFolder, NotFound, searchTools } from "../src/core/tool-discovery.ts";
import type { ToolRow } from "../src/core/tool-discovery.ts";
import { EXTRA_ENTRIES, TOOL_SPECS } from "../src/core/tool-signs.ts";
import type { ToolSpec } from "../src/core/tool-signs.ts";

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
const cleanups: (() => Promise<void> | void)[] = [];
after(async () => { for (const c of cleanups) await c(); });

async function fake(handler: Handler): Promise<{ port: number; seen: { method: string; path: string; auth: string | undefined }[] }> {
  const seen: { method: string; path: string; auth: string | undefined }[] = [];
  const server: Server = createServer((req, res) => {
    seen.push({ method: req.method ?? "", path: req.url ?? "", auth: req.headers.authorization });
    handler(req, res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  cleanups.push(() => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }));
  return { port: (server.address() as AddressInfo).port, seen };
}
const json = (status: number, body: unknown): Handler => (_q, res) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const paperclip = (companies: Handler): Handler => (q, res) => (q.url === "/api/health" ? json(200, { status: "ok", deploymentMode: "local_trusted" })(q, res) : companies(q, res));

async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((r) => server.close(() => r()));
  return port;
}
const temp = (): string => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-tools-"));
  cleanups.push(() => rmSync(d, { recursive: true, force: true }));
  return d;
};

/** The real table, but every address points at `ports` (else at a closed port): no test asks the real places. */
async function specs(ports: Record<string, number> = {}): Promise<ToolSpec[]> {
  const closed = await closedPort();
  return TOOL_SPECS.map((s) => ({ ...s, addresses: s.addresses.map((a) => ({ ...a, origin: `http://127.0.0.1:${ports[s.id] ?? closed}` })) }));
}
const fakeEnv = (home: string, bin: string): Env => ({ home, platform: process.platform, env: { PATH: bin, PATHEXT: ".CMD;.EXE" } });
const row = (rows: ToolRow[], id: string): ToolRow => rows.find((r) => r.id === id)!;

describe("the table of signs", () => {
  it("has one entry for every catalog tool, and every entry is in a catalog", () => {
    const ids = new Set([...loadCatalog().map((c) => c.id), ...EXTRA_ENTRIES.map((e) => e.id)]);
    assert.deepEqual([...ids].sort(), TOOL_SPECS.map((s) => s.id).sort());
  });
  it("every address is loopback and every sign has a source", () => {
    for (const s of TOOL_SPECS) {
      for (const a of s.addresses) { assert.match(a.origin, /^http:\/\/127\.0\.0\.1:\d+$/); assert.ok(a.source.length > 10); }
      for (const c of [...s.commands, ...s.folders]) assert.ok(c.source.length > 10);
    }
  });
  it("a tool is supported when the catalog says an adapter exists, or it is an extra entry with one", () => {
    for (const c of loadCatalog()) assert.equal(TOOL_SPECS.find((s) => s.id === c.id)?.supported, c.status === "adapter");
  });
});

describe("the three signs", () => {
  it("an address that answers: the names and number of the companies, no key, GET only, archived left out", async () => {
    const g = await fake(paperclip(json(200, [{ id: "1", name: "Alpha Co" }, { id: "2", name: "Old", status: "archived" }, { id: "3", name: "Beta Co", status: "active" }])));
    const rows = await searchTools({ specs: await specs({ paperclip: g.port }), env: fakeEnv(temp(), temp()) });
    const r = row(rows, "paperclip");
    assert.deepEqual([r.found, r.via, r.supported, r.connected, r.state], ["running", ["address"], true, false, "ready"]);
    assert.deepEqual(r.detail, { count: 2, companies: ["Alpha Co", "Beta Co"] });
    assert.equal(r.address, `http://127.0.0.1:${g.port}`);
    assert.ok(g.seen.every((s) => s.method === "GET" && s.auth === undefined));
  });
  it("a company list that asks for a sign-in is needs, never connected by a key", async () => {
    const g = await fake(paperclip(json(401, { error: "no" })));
    const r = row(await searchTools({ specs: await specs({ paperclip: g.port }), env: fakeEnv(temp(), temp()) }), "paperclip");
    assert.deepEqual([r.found, r.state, r.code], ["running", "needs", "refused"]);
    assert.ok(g.seen.every((s) => s.auth === undefined));
  });
  it("a bad company list is an error, a redirect is refused", async () => {
    const bad = await fake(paperclip(json(200, { not: "a list" })));
    assert.equal(row(await searchTools({ specs: await specs({ paperclip: bad.port }), env: fakeEnv(temp(), temp()) }), "paperclip").code, "bad-answer");
    const redirect = await fake((_q, res) => { res.writeHead(302, { location: "http://127.0.0.1:1/" }); res.end(); });
    assert.equal(row(await searchTools({ specs: await specs({ paperclip: redirect.port }), env: fakeEnv(temp(), temp()) }), "paperclip").found, "absent");
  });
  it("something else on the port is not taken for the tool", async () => {
    const g = await fake(json(200, { hello: "world" }));
    assert.equal(row(await searchTools({ specs: await specs({ paperclip: g.port, openclaw: g.port }), env: fakeEnv(temp(), temp()) }), "paperclip").found, "absent");
  });
  it("a gateway page that names the product is running; a page that does not is not", async () => {
    const yes = await fake((_q, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<title>OpenClaw Control</title>"); });
    const r = row(await searchTools({ specs: await specs({ openclaw: yes.port }), env: fakeEnv(temp(), temp()) }), "openclaw");
    assert.deepEqual([r.found, r.state], ["running", "ready"]);
  });
  it("a command on the PATH is found and never run; PATHEXT counts on Windows", async () => {
    const bin = temp();
    const marker = path.join(temp(), "ran.txt");
    const name = process.platform === "win32" ? "gemini.cmd" : "gemini";
    writeFileSync(path.join(bin, name), process.platform === "win32" ? `@echo ran > "${marker}"\r\n` : `#!/bin/sh\necho ran > "${marker}"\n`);
    chmodSync(path.join(bin, name), 0o755);
    const r = row(await searchTools({ specs: await specs(), env: fakeEnv(temp(), bin) }), "gemini-cli");
    assert.deepEqual([r.found, r.via, r.supported, r.state, r.code], ["installed", ["command"], false, "needs", "adapter"]);
    assert.match(r.needs ?? "", /not supported yet/);
    assert.equal(existsSync(marker), false);
  });
  it("a data folder in the home is found by existing only", async () => {
    const home = temp();
    mkdirSync(path.join(home, ".codex"));
    writeFileSync(path.join(home, ".codex", "config.toml"), "SECRET-BODY-NEVER-READ");
    mkdirSync(path.join(home, ".config", "opencode"), { recursive: true });
    const rows = await searchTools({ specs: await specs(), env: fakeEnv(home, temp()) });
    assert.deepEqual([row(rows, "codex-cli").found, row(rows, "codex-cli").via], ["installed", ["folder"]]);
    assert.deepEqual(row(rows, "opencode").via, ["folder"]);
    assert.ok(!JSON.stringify(rows).includes("SECRET-BODY"));
  });
  it("Claude Code: the number of recent sessions from the file names, not their text", async () => {
    const home = temp();
    const proj = path.join(home, ".claude", "projects", "p1");
    mkdirSync(proj, { recursive: true });
    writeFileSync(path.join(proj, "a.jsonl"), "{\"text\":\"PRIVATE-CONVERSATION\"}\n");
    writeFileSync(path.join(proj, "b.jsonl"), "{}\n");
    writeFileSync(path.join(proj, "c.jsonl"), "{}\n");
    const old = new Date(Date.now() - 30 * 86_400_000);
    utimesSync(path.join(proj, "c.jsonl"), old, old);
    const rows = await searchTools({ specs: await specs(), env: fakeEnv(home, temp()) });
    const r = row(rows, "claude-code");
    assert.deepEqual([r.found, r.via, r.state, r.detail], ["installed", ["folder"], "ready", { count: 2 }]);
    assert.ok(!JSON.stringify(rows).includes("PRIVATE"));
  });
  it("CLAUDE_CONFIG_DIR moves the folder", async () => {
    const home = temp();
    const cfg = temp();
    mkdirSync(path.join(cfg, "projects", "x"), { recursive: true });
    writeFileSync(path.join(cfg, "projects", "x", "s.jsonl"), "{}\n");
    const env = { ...fakeEnv(home, temp()), env: { PATH: "", CLAUDE_CONFIG_DIR: cfg } };
    assert.equal(row(await searchTools({ specs: await specs(), env }), "claude-code").detail?.count, 1);
  });
  it("nothing found is absent, and the connected flag turns ready into connected", async () => {
    const env = fakeEnv(temp(), temp());
    const none = await searchTools({ specs: await specs(), env });
    assert.ok(none.every((r) => r.found === "absent" && r.state === "absent" && !r.connected && r.via.length === 0));
    const g = await fake(paperclip(json(200, [])));
    const r = row(await searchTools({ specs: await specs({ paperclip: g.port }), env, connected: (id, at) => id === "paperclip" && at !== undefined }), "paperclip");
    assert.deepEqual([r.connected, r.state, r.detail], [true, "ready", { count: 0, companies: [] }]);
  });
  it("an installed tool that has an address and does not answer needs to be started", async () => {
    const home = temp();
    mkdirSync(path.join(home, ".paperclip"));
    const r = row(await searchTools({ specs: await specs(), env: fakeEnv(home, temp()) }), "paperclip");
    assert.deepEqual([r.found, r.state, r.code], ["installed", "needs", "start"]);
  });
});

describe("by hand", () => {
  it("an address: the same row; ws is read as http; another host is refused before any request", async () => {
    const g = await fake(paperclip(json(200, [{ id: "1", name: "Alpha Co" }])));
    const o = { specs: await specs(), env: fakeEnv(temp(), temp()) };
    const r = await checkAddress(`http://127.0.0.1:${g.port}`, o);
    assert.deepEqual([r.id, r.found, r.detail?.count], ["paperclip", "running", 1]);
    const c = await fake((_q, res) => { res.writeHead(200); res.end("OpenClaw"); });
    assert.equal((await checkAddress(`ws://127.0.0.1:${c.port}`, o)).id, "openclaw");
    const before = g.seen.length;
    await assert.rejects(checkAddress("http://192.168.1.5:3100", o), NotFound);
    await assert.rejects(checkAddress("not an address", o), NotFound);
    await assert.rejects(checkAddress(`http://127.0.0.1:${await closedPort()}`, o), /nothing ZenArch knows/);
    assert.equal(g.seen.length, before);
  });
  it("a folder: must exist, be absolute and be a known data folder", async () => {
    const home = temp();
    const codex = path.join(home, "x", ".codex");
    mkdirSync(codex, { recursive: true });
    const o = { specs: await specs(), env: fakeEnv(home, temp()) };
    const r = await checkFolder(codex, o);
    assert.deepEqual([r.id, r.via, r.found], ["codex-cli", ["folder"], "installed"]);
    await assert.rejects(checkFolder("relative/.codex", o), NotFound);
    await assert.rejects(checkFolder(path.join(home, "missing", ".codex"), o), /does not exist/);
    await assert.rejects(checkFolder(home, o), /not the data folder/);
  });
});
