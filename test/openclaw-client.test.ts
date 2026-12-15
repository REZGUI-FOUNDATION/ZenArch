// Task P5-022 (board 15/12/2026, Q13): the OpenClaw client signs the challenge with an owner-only device
// key, sends only read methods, refuses any address off this PC, and never keeps the device token.
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { loopbackUrl, readGateway, type Socket } from "../src/adapters/openclaw/client.ts";
import { DEVICE_KEY_FILE, loadDevice } from "../src/adapters/openclaw/device.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/openclaw/sessions-2026-12-15.json", import.meta.url), "utf8")) as Record<string, unknown>;

// An in-process gateway: challenge, check the v3 signature, answer the read methods from the fixture.
function fakeGateway(sent: Record<string, unknown>[], opts: { refuse?: boolean } = {}) {
  return (): Socket => {
    const s: Socket = {
      onmessage: null, onerror: null, onclose: null,
      close: () => {},
      send(text) {
        const f = JSON.parse(text) as { id: string; method: string; params: Record<string, unknown> };
        sent.push(f);
        const reply = (frame: unknown) => queueMicrotask(() => s.onmessage?.({ data: JSON.stringify(frame) }));
        if (f.method === "connect") {
          const d = f.params["device"] as { id: string; publicKey: string; signature: string; signedAt: number; nonce: string };
          const payload = ["v3", d.id, "cli", "cli", "operator", "operator.read", String(d.signedAt), "", d.nonce, "linux", ""].join("|");
          const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: d.publicKey }, format: "jwk" });
          const good = verify(null, Buffer.from(payload), key, Buffer.from(d.signature, "base64url"));
          return reply(good && !opts.refuse ? { type: "res", id: "connect", ok: true, payload: { type: "hello-ok", auth: { deviceToken: "dt-secret" } } } : { type: "res", id: "connect", ok: false, error: { code: "NOT_PAIRED" } });
        }
        reply({ type: "res", id: f.id, ok: true, payload: fixture[f.method] });
      },
    };
    queueMicrotask(() => s.onmessage?.({ data: JSON.stringify({ type: "event", event: "connect.challenge", payload: { nonce: "n-1", ts: 1797343794777 } }) }));
    return s;
  };
}

describe("OpenClaw read-only client (P5-022)", () => {
  it("signs with an owner-only key kept across runs and reads the two read methods", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-oc-"));
    const device = loadDevice(home);
    assert.equal(loadDevice(home).id, device.id, "the same key on the next run");
    if (process.platform !== "win32") assert.equal(statSync(path.join(home, DEVICE_KEY_FILE)).mode & 0o777, 0o600);
    const sent: Record<string, unknown>[] = [];
    const got = await readGateway("ws://127.0.0.1:18789", device, ["sessions.list", "agents.list"], { open: fakeGateway(sent), platform: "linux" });
    assert.deepEqual(Object.keys(got).sort(), ["agents.list", "sessions.list"]);
    assert.deepEqual(sent.map((f) => f["method"]), ["connect", "sessions.list", "agents.list"]);
    assert.deepEqual((sent[0]!["params"] as { scopes: string[] }).scopes, ["operator.read"]);
    assert.deepEqual(readdirSync(home), [DEVICE_KEY_FILE], "the device token is not kept anywhere");
    assert.equal(JSON.stringify(got).includes("dt-secret"), false);
  });

  it("refuses non-read methods, addresses off this PC, and a refused connect", async () => {
    const device = loadDevice(mkdtempSync(path.join(tmpdir(), "zen-oc-")));
    await assert.rejects(readGateway("ws://127.0.0.1:1", device, ["sessions.send" as never]), /not a read method/);
    for (const url of ["ws://192.168.1.5:18789", "wss://127.0.0.1:18789", "http://127.0.0.1:18789"]) assert.throws(() => loopbackUrl(url));
    await assert.rejects(readGateway("ws://10.0.0.2:18789", device, ["sessions.list"]), /loopback only/);
    await assert.rejects(readGateway("ws://127.0.0.1:18789", device, ["sessions.list"], { open: fakeGateway([], { refuse: true }), platform: "linux" }), /refused connect: NOT_PAIRED/);
  });
});
