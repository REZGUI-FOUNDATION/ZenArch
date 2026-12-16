import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { runToken } from "../src/cli/token.ts";
import { COOKIE_LIFE_S, tokenCookie } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { liveTokenReader, readServerFile, readTokenFile, stableToken, writeServerFile } from "../src/server/server-file.ts";

const dirs: string[] = [];
const fresh = () => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-token-"));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const io = () => {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s) }, out, err };
};
const get = (port: number, headers: Record<string, string>) =>
  new Promise<{ status: number; cookie?: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/sitrep", headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      res.on("end", () => resolve({ status: res.statusCode ?? 0, ...(res.headers["set-cookie"]?.[0] === undefined ? {} : { cookie: res.headers["set-cookie"][0] }) }));
    });
    req.on("error", reject);
    req.end();
  });

describe("zenarch token rotate (P2-121)", () => {
  it("the cookie lasts 7 days, not a year", () => {
    assert.equal(COOKIE_LIFE_S, 604800);
    assert.match(tokenCookie("abc", 3700), /Max-Age=604800/);
  });

  it("a new token is saved, server.json follows, the audit has a line and no token is printed", () => {
    const home = fresh();
    const old = stableToken(home);
    writeServerFile(home, { pid: 1, port: 3700, token: old, version: "0.1.0" });
    const r = io();
    assert.equal(runToken(["rotate", "--home", home], r.io, () => new Date("2026-12-16T10:00:00Z")), 0);
    const now = readTokenFile(home)!;
    assert.notEqual(now, old);
    assert.equal(readServerFile(home)?.token, now);
    assert.equal(r.out.join("").includes(now), false, "the token is never printed");
    const audit = readFileSync(path.join(home, "audit", "2026-12-16.jsonl"), "utf8");
    assert.match(audit, /"action":"token.rotate"/);
    assert.equal(audit.includes(now) || audit.includes(old), false);
    assert.equal(runToken(["nope"], io().io), 2);
    assert.equal(runToken(["rotate", "--home", path.join(home, "missing")], io().io), 1);
  });

  it("the running server refuses the old cookie at once and renews the new one", async () => {
    const home = fresh();
    const old = stableToken(home);
    const s = await startServer({ home, port: 0, token: old, liveToken: liveTokenReader(home, old) });
    try {
      const cookie = (t: string) => ({ cookie: `zenarch_token=${t}` });
      const before = await get(s.port, cookie(old));
      assert.equal(before.status, 200);
      assert.match(before.cookie ?? "", /Max-Age=604800/, "each request renews the cookie");
      runToken(["rotate", "--home", home], io().io);
      const fresh2 = readTokenFile(home)!;
      assert.equal((await get(s.port, cookie(old))).status, 401, "the old cookie is refused");
      assert.equal((await get(s.port, { "x-zenarch-token": old })).status, 401, "and the old header");
      assert.equal((await get(s.port, cookie(fresh2))).status, 200);
      writeFileSync(path.join(home, "auth-token"), "short\n");
      assert.equal((await get(s.port, cookie(fresh2))).status, 200, "a damaged file keeps the last good token, never opens");
      assert.equal((await get(s.port, cookie("short"))).status, 401);
    } finally {
      await s.close();
    }
  });
});

describe("one cookie per port (P6-085)", () => {
  it("a second server on another port with another token does not sign the first one out; the old name is read once", async () => {
    const a = await startServer({ home: fresh(), port: 0, token: "a".repeat(40) });
    const b = await startServer({ home: fresh(), port: 0, token: "b".repeat(40) });
    try {
      const setAt = async (s: typeof a, t: string) => (await get(s.port, { cookie: `zenarch_token=${t}` })).cookie ?? "";
      assert.match(await setAt(a, "a".repeat(40)), new RegExp(`^zenarch_token_${a.port}=a+;`), "the old name is accepted and the new name is set");
      const both = `zenarch_token_${a.port}=${"a".repeat(40)}; zenarch_token_${b.port}=${"b".repeat(40)}`;
      assert.equal((await get(a.port, { cookie: both })).status, 200);
      assert.equal((await get(b.port, { cookie: both })).status, 200, "each server reads only its own name");
      assert.equal((await get(b.port, { cookie: `zenarch_token_${a.port}=${"a".repeat(40)}` })).status, 401, "another port's cookie is not b's");
      assert.equal((await get(a.port, { cookie: `zenarch_token_${b.port}=${"b".repeat(40)}; zenarch_token_${a.port}=${"a".repeat(40)}` })).status, 200, "b's cookie does not hide a's");
    } finally {
      await a.close();
      await b.close();
    }
  });
});
