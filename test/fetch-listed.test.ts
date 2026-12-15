import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

import { fetchListed, refusal, USER_AGENT } from "../src/core/fetch-listed.ts";

let server: Server;
let other: Server;
let host = "";
let otherHost = "";
const seen: { ua: string | undefined; cookie: string | undefined }[] = [];

const listen = (s: Server): Promise<string> =>
  new Promise((resolve) => s.listen(0, "127.0.0.1", () => resolve(`127.0.0.1:${(s.address() as AddressInfo).port}`)));

before(async () => {
  server = createServer((req, res) => {
    seen.push({ ua: req.headers["user-agent"], cookie: req.headers.cookie });
    if (req.url === "/index.json") return res.end('{"v":1}');
    if (req.url === "/big") return res.end("x".repeat(2048));
    if (req.url === "/hop") return res.writeHead(302, { location: "/index.json" }).end();
    if (req.url === "/away") return res.writeHead(302, { location: `http://${otherHost}/index.json` }).end();
    if (req.url === "/loop") return res.writeHead(302, { location: "/loop" }).end();
    if (req.url === "/slow") return setTimeout(() => res.end("late"), 500);
    res.writeHead(404).end();
  });
  other = createServer((_req, res) => res.end("must not be reached"));
  host = await listen(server);
  otherHost = await listen(other);
});
after(() => {
  server.closeAllConnections();
  server.close();
  other.close();
});

describe("fetchListed (P8-026)", () => {
  it("refuses hosts off the list, other schemes and plain http off loopback, before any request", () => {
    assert.equal(refusal("https://example.org/i.json", ["example.org"]), undefined);
    assert.match(refusal("https://evil.example/i.json", ["example.org"]) ?? "", /not on the list/);
    assert.match(refusal("http://example.org/i.json", ["example.org"]) ?? "", /loopback/);
    assert.match(refusal("file:///etc/passwd", ["example.org"]) ?? "", /scheme/);
    assert.match(refusal("https://u:p@example.org/", ["example.org"]) ?? "", /password/);
  });

  it("fetches a listed address with a fixed user agent and no cookie", async () => {
    const got = await fetchListed(`http://${host}/index.json`, [host]);
    assert.deepEqual(got, { ok: true, url: `http://${host}/index.json`, body: Buffer.from('{"v":1}') });
    assert.deepEqual(seen.at(-1), { ua: USER_AGENT, cookie: undefined });
  });

  it("follows a redirect on the list and refuses one that leaves it", async () => {
    assert.equal((await fetchListed(`http://${host}/hop`, [host])).ok, true);
    const away = await fetchListed(`http://${host}/away`, [host]);
    assert.equal(away.ok, false);
    assert.match(away.ok ? "" : away.reason, /not on the list/);
    const loop = await fetchListed(`http://${host}/loop`, [host]);
    assert.match(loop.ok ? "" : loop.reason, /more than 3 redirects/);
  });

  it("caps the size and the time, and reports a server error", async () => {
    const big = await fetchListed(`http://${host}/big`, [host], { maxBytes: 1024 });
    assert.match(big.ok ? "" : big.reason, /larger than 1024 bytes/);
    const slow = await fetchListed(`http://${host}/slow`, [host], { timeoutMs: 100 });
    assert.match(slow.ok ? "" : slow.reason, /no answer within 100 ms/);
    const missing = await fetchListed(`http://${host}/missing`, [host]);
    assert.match(missing.ok ? "" : missing.reason, /answered 404/);
  });
});
