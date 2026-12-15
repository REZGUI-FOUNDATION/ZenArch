// Task P5-024 (board 15/12/2026, Q10): the gateway secret is set only by the human, kept owner-only,
// never written to the audit log, and sent (and signed) only in the connect request.
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { readGateway, type Socket } from "../src/adapters/openclaw/client.ts";
import { DEVICE_KEY_FILE, loadDevice } from "../src/adapters/openclaw/device.ts";
import { readGatewaySecret, SECRET_FILE, setGatewaySecret } from "../src/adapters/openclaw/secret.ts";
import { skipped } from "../src/core/backup.ts";

const VALUE = "zen-test-shared-token-7";
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("OpenClaw gateway secret (P5-024)", () => {
  it("only the human sets it; owner-only; the audit never holds the value", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-oc-sec-"));
    assert.throws(() => setGatewaySecret(home, { kind: "agent", id: "x" }, VALUE), /only the human/);
    assert.equal(readGatewaySecret(home), undefined);
    assert.throws(() => setGatewaySecret(home, { kind: "human" }, "two\nlines"), /one line/);
    setGatewaySecret(home, { kind: "human" }, `  ${VALUE} `);
    assert.equal(readGatewaySecret(home), VALUE);
    assert.ok(skipped(SECRET_FILE) && skipped(DEVICE_KEY_FILE), "a backup leaves both OpenClaw keys out");
    if (process.platform !== "win32") assert.equal(statSync(path.join(home, SECRET_FILE)).mode & 0o777, 0o600);
    setGatewaySecret(home, { kind: "human" }, undefined);
    assert.equal(readGatewaySecret(home), undefined);
    const log = audit(home);
    assert.match(log, /openclaw\.secret\.refused.*openclaw\.secret\.set.*openclaw\.secret\.remove/s);
    assert.equal(log.includes(VALUE), false);
  });

  it("the client sends the token in auth and signs it into the device payload", async () => {
    const device = loadDevice(mkdtempSync(path.join(tmpdir(), "zen-oc-sec-")));
    let checked = false;
    const open = (): Socket => {
      const s: Socket = {
        onmessage: null, onerror: null, onclose: null, close: () => {},
        send(text) {
          const f = JSON.parse(text) as { id: string; method: string; params: { auth?: { token?: string }; device: { id: string; publicKey: string; signature: string; signedAt: number; nonce: string } } };
          const reply = (frame: unknown) => queueMicrotask(() => s.onmessage?.({ data: JSON.stringify(frame) }));
          if (f.method !== "connect") return reply({ type: "res", id: f.id, ok: true, payload: { sessions: [] } });
          const d = f.params.device;
          const payload = ["v3", d.id, "cli", "cli", "operator", "operator.read", String(d.signedAt), f.params.auth?.token ?? "", d.nonce, "linux", ""].join("|");
          checked = f.params.auth?.token === VALUE && verify(null, Buffer.from(payload), createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: d.publicKey }, format: "jwk" }), Buffer.from(d.signature, "base64url"));
          reply({ type: "res", id: "connect", ok: checked });
        },
      };
      queueMicrotask(() => s.onmessage?.({ data: JSON.stringify({ type: "event", event: "connect.challenge", payload: { nonce: "n", ts: 1 } }) }));
      return s;
    };
    await readGateway("ws://127.0.0.1:18789", device, ["sessions.list"], { open, platform: "linux", token: VALUE });
    assert.equal(checked, true);
  });
});
