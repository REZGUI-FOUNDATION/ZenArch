// One-step open (#166): stable token, server.json, port probe, and the sign-in page.
import { createServer as createHttpServer } from "node:http";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { startServer } from "../src/server/http.ts";
import { findRunning, portFree, readServerFile, removeServerFile, stableToken, startUrlFor, writeServerFile } from "../src/server/server-file.ts";

const tempHome = (): string => mkdtempSync(path.join(tmpdir(), "zenarch-sf-"));

test("stableToken is created once and then reused", () => {
  const home = tempHome();
  const a = stableToken(home);
  assert.match(a, /^[\w-]{32,}$/);
  assert.equal(stableToken(home), a);
  assert.equal(readFileSync(path.join(home, "auth-token"), "utf8").trim(), a);
});

test("server.json round trip; remove only for the same pid", () => {
  const home = tempHome();
  const info = { pid: 4242, port: 3701, token: "t".repeat(40), version: "0.1.0" };
  writeServerFile(home, info);
  assert.deepEqual(readServerFile(home), info);
  removeServerFile(home, 1);
  assert.deepEqual(readServerFile(home), info);
  removeServerFile(home, 4242);
  assert.equal(readServerFile(home), undefined);
});

test("findRunning answers only when the server accepts the token", async () => {
  const home = tempHome();
  const token = stableToken(home);
  const server = await startServer({ home, port: 0, token });
  try {
    writeServerFile(home, { pid: process.pid, port: server.port, token, version: "x" });
    assert.equal((await findRunning(home))?.port, server.port);
    writeServerFile(home, { pid: process.pid, port: server.port, token: "w".repeat(40), version: "x" });
    assert.equal(await findRunning(home), undefined);
    assert.equal(startUrlFor(server.port, token), server.startUrl);
  } finally {
    await server.close();
  }
});

test("a server that is slow to build the report still counts as running", async () => {
  const home = tempHome();
  const token = stableToken(home);
  const asked: string[] = [];
  const slow = createHttpServer((req, res) => {
    asked.push(req.url ?? "");
    if (req.url === "/") res.end("ok"); // anything else never answers
  });
  await new Promise<void>((r) => slow.listen(0, "127.0.0.1", () => r()));
  try {
    const port = (slow.address() as { port: number }).port;
    writeServerFile(home, { pid: process.pid, port, token, version: "0.1.0" });
    assert.equal((await findRunning(home))?.port, port);
    assert.deepEqual(asked, ["/"]);
  } finally {
    slow.closeAllConnections();
    await new Promise<void>((r) => slow.close(() => r()));
  }
});

test("portFree is false for a bound port", async () => {
  const busy = createServer();
  await new Promise<void>((r) => busy.listen(0, "127.0.0.1", () => r()));
  const port = (busy.address() as { port: number }).port;
  assert.equal(await portFree(port), false);
  await new Promise<void>((r) => busy.close(() => r()));
  assert.equal(await portFree(port), true);
});

test("a browser without the cookie gets the one-step sign-in page; API callers get text", async () => {
  const home = tempHome();
  const server = await startServer({ home, port: 0 });
  try {
    const base = `http://127.0.0.1:${server.port}`;
    const page = await fetch(`${base}/`, { headers: { accept: "text/html" } });
    assert.equal(page.status, 401);
    assert.match(page.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await page.text(), /Type <code>zenarch<\/code>/);
    const api = await fetch(`${base}/api/sitrep`, { headers: { accept: "text/html" } });
    assert.match(api.headers.get("content-type") ?? "", /text\/plain/);
    await api.body?.cancel();
  } finally {
    await server.close();
  }
});

test("the sign-in page has an English and Arabic switch that is remembered by a cookie", async () => {
  const home = tempHome();
  const server = await startServer({ home, port: 0 });
  try {
    const base = `http://127.0.0.1:${server.port}`;
    const html = { accept: "text/html" };
    const en = await (await fetch(`${base}/`, { headers: { ...html, "accept-language": "en" } })).text();
    assert.match(en, /lang="en" dir="ltr"/);
    assert.match(en, /href="\?lang=ar"/);
    const ar = await fetch(`${base}/?lang=ar`, { headers: html });
    assert.equal(ar.status, 401);
    assert.match(ar.headers.get("set-cookie") ?? "", /^zenarch_lang=ar;/);
    assert.match(ar.headers.get("content-security-policy") ?? "", /script-src 'self'/);
    const arText = await ar.text();
    assert.match(arText, /dir="rtl"/);
    assert.match(arText, /href="\?lang=en"/);
    assert.doesNotMatch(arText, /<script|style=/);
    const saved = await (await fetch(`${base}/`, { headers: { ...html, cookie: "zenarch_lang=ar" } })).text();
    assert.match(saved, /dir="rtl"/);
    const browser = await (await fetch(`${base}/`, { headers: { ...html, "accept-language": "ar-DZ,ar;q=0.9" } })).text();
    assert.match(browser, /dir="rtl"/);
    const junk = await (await fetch(`${base}/?lang=fr`, { headers: { ...html, "accept-language": "en" } })).text();
    assert.match(junk, /lang="en"/);
  } finally {
    await server.close();
  }
});
