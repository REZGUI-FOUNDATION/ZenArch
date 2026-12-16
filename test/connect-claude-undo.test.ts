// Task P1-105: undo of the connect, from the backup, only while the file is what ZenArch wrote. Fake homes only.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { halt } from "../src/core/halt.ts";
import { PairingCodes, pairPhone } from "../src/core/phones.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { connectClaudeRoute } from "../src/server/connect-claude.ts";
import { connectUndoRoute } from "../src/server/connect-claude-undo.ts";
import { PHONE_COOKIE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes } from "../src/server/serve.ts";

function call(port: number, method: string, p: string, body?: unknown): Promise<{ status: number; text: string }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

let looks = 0;
async function withHomes(before: Buffer | undefined, fn: (port: number, zen: string, file: string) => Promise<void>): Promise<void> {
  const user = mkdtempSync(path.join(tmpdir(), "zen-undo-user-"));
  mkdirSync(path.join(user, ".claude"));
  const file = path.join(user, ".claude", "settings.json");
  if (before !== undefined) writeFileSync(file, before);
  const zen = mkdtempSync(path.join(tmpdir(), "zen-undo-home-"));
  const s = await startServer({ home: zen, port: 0, token: "tok", routes: [connectClaudeRoute(zen, { file }, () => void looks++), connectUndoRoute(zen, () => file, () => void looks++)] });
  try {
    await fn(s.port, zen, file);
  } finally {
    await s.close();
  }
}
const get = async (port: number) => JSON.parse((await call(port, "GET", "/api/connect-claude")).text);
const connect = async (port: number) => (await call(port, "POST", "/api/connect-claude", { plan: (await get(port)).planId })).status;
const audit = (zen: string) => readdirSync(path.join(zen, "audit")).map((f) => readFileSync(path.join(zen, "audit", f), "utf8")).join("");

const ORIGINAL = Buffer.from('{\r\n\t"theme"  : "dark",\r\n  "note": "caf\u00e9 \u0639\u0631\u0628\u064a"\r\n}', "utf8");

test("undo restores the old file byte for byte, audited without path or content, once", async () => {
  assert.ok(WRITE_PATHS.includes("/api/connect-claude/undo"));
  await withHomes(ORIGINAL, async (port, zen, file) => {
    assert.equal((await get(port)).undo.available, false, "nothing to undo before a connect");
    looks = 0;
    assert.equal(await connect(port), 200);
    assert.equal(looks, 1, "the sensors are looked at again after a connect");
    const view = (await get(port)).undo;
    assert.equal(view.available, true);
    assert.equal(view.mode, "restore");
    const out = await call(port, "POST", "/api/connect-claude/undo", { plan: view.id });
    assert.equal(out.status, 200);
    assert.deepEqual(readFileSync(file), ORIGINAL);
    assert.equal(looks, 2, "and after an undo");
    const log = audit(zen);
    assert.match(log, /"action":"claude\.connect-undo"/);
    assert.ok(!log.includes(path.dirname(file).replace(/\\/g, "\\\\")) && !log.includes("theme"));
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: view.id })).status, 409, "a second undo is refused");
    const state = readFileSync(path.join(zen, "control", "claude-connect.json"), "utf8");
    assert.ok(!state.includes("theme"));
    assert.equal((await get(port)).state, "plan", "the card can connect again");
  });
});

test("the state kept in the ZenArch home holds hashes and a base name, never the settings text", async () => {
  await withHomes(ORIGINAL, async (port, zen) => {
    await connect(port);
    const state = readFileSync(path.join(zen, "control", "claude-connect.json"), "utf8");
    assert.ok(!state.includes("theme") && !state.includes("hooks") && !state.includes(tmpdir().replace(/\\/g, "\\\\")));
    assert.match(state, /"wrote": "[0-9a-f]{64}"/);
  });
});

test("no file before: the undo removes the file, only while it still matches", async () => {
  await withHomes(undefined, async (port, _zen, file) => {
    await connect(port);
    const view = (await get(port)).undo;
    assert.equal(view.mode, "remove");
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: view.id })).status, 200);
    assert.equal(existsSync(file), false);
  });
  await withHomes(undefined, async (port, _zen, file) => {
    await connect(port);
    const view = (await get(port)).undo;
    writeFileSync(file, `${readFileSync(file, "utf8")} `);
    const out = await call(port, "POST", "/api/connect-claude/undo", { plan: view.id });
    assert.equal(out.status, 409);
    assert.equal(existsSync(file), true, "a later change is never removed");
  });
});

test("a file changed after the write, or a changed backup, refuses the undo and writes nothing", async () => {
  await withHomes(ORIGINAL, async (port, _zen, file) => {
    await connect(port);
    const view = (await get(port)).undo;
    const changed = Buffer.from(`${readFileSync(file, "utf8")}\n`);
    writeFileSync(file, changed);
    const now = await get(port);
    assert.equal(now.undo.available, false);
    assert.match(now.undo.reason, /changed after ZenArch wrote it/);
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: view.id })).status, 409);
    assert.deepEqual(readFileSync(file), changed);
  });
  await withHomes(ORIGINAL, async (port, _zen, file) => {
    await connect(port);
    const backup = readdirSync(path.dirname(file)).find((f) => f.includes("zenarch-backup"))!;
    writeFileSync(path.join(path.dirname(file), backup), "tampered");
    assert.equal((await get(port)).undo.available, false);
    unlinkSync(path.join(path.dirname(file), backup));
    assert.equal((await get(port)).undo.available, false);
  });
});

test("the browser sends only the id: other fields, a bad id, a stale id are refused", async () => {
  await withHomes(ORIGINAL, async (port, _zen, file) => {
    await connect(port);
    const written = readFileSync(file);
    const view = (await get(port)).undo;
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: view.id, backup: "settings.json.zenarch-backup-1" })).status, 400);
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: view.id, path: "/x" })).status, 400);
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: "../x" })).status, 400);
    assert.equal((await call(port, "POST", "/api/connect-claude/undo", { plan: "a".repeat(64) })).status, 409);
    assert.deepEqual(readFileSync(file), written);
  });
});

test("while ZenArch is halted the undo writes nothing", async () => {
  await withHomes(ORIGINAL, async (port, zen, file) => {
    await connect(port);
    const written = readFileSync(file);
    const view = (await get(port)).undo;
    halt(zen, { kind: "human", id: "board" });
    const out = await call(port, "POST", "/api/connect-claude/undo", { plan: view.id });
    assert.equal(out.status, 403);
    assert.equal(JSON.parse(out.text).rule, "halt");
    assert.deepEqual(readFileSync(file), written);
  });
});

test("the phone listener never reaches the undo", async () => {
  const zen = mkdtempSync(path.join(tmpdir(), "zen-undo-phone-"));
  const codes = new PairingCodes();
  const { token } = pairPhone(zen, codes, { code: codes.create(zen, { kind: "human" }).code, name: "p" });
  const listener = await startPhoneListener({ home: zen, address: "192.168.1.20", port: 0, bind: "127.0.0.1", routes: phoneRoutes(zen, mkdtempSync(path.join(tmpdir(), "zen-undo-ui-"))) });
  const host = phoneHost("192.168.1.20", listener.port);
  const headers = { host, cookie: `${PHONE_COOKIE}=${token}`, origin: `http://${host}`, "content-type": "application/json" };
  try {
    const out = await new Promise<number>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: listener.port, path: "/api/connect-claude/undo", method: "POST", headers }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
      req.on("error", reject);
      req.end(JSON.stringify({ plan: "a".repeat(64) }));
    });
    assert.equal(out, 405);
  } finally {
    await listener.close();
  }
});
