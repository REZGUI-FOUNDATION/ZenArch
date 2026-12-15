// The device identity ZenArch shows an OpenClaw gateway (task P5-022, board 15/12/2026, Q13: one key in an
// owner-only file, loopback only, read only, the gateway's device token is not kept).
// OpenClaw 2026.12.12 refuses a client without a signed Ed25519 device identity, even with auth "none"
// (docs/gateway/protocol/auth.md and handshake.md in that package, read 15/12/2026; checked on a real
// loopback gateway, docs/design/P5-001-second-orchestrator.md). The key opens nothing but that gateway.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { resolveInside } from "../../core/paths.ts";

export const DEVICE_KEY_FILE = "openclaw-device.key";

export interface Device { id: string; publicKey: string; key: KeyObject }

/** The saved key, made once on first use; the file is owner-only and holds only this key (PKCS#8 PEM). */
export function loadDevice(home: string): Device {
  const file = resolveInside(home, DEVICE_KEY_FILE);
  let key: KeyObject;
  if (existsSync(file)) key = createPrivateKey(readFileSync(file, "utf8"));
  else {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    key = generateKeyPairSync("ed25519").privateKey;
    writeFileSync(file, key.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
  }
  chmodSync(file, 0o600);
  if (key.asymmetricKeyType !== "ed25519") throw new Error(`${DEVICE_KEY_FILE} is not an Ed25519 key`);
  const raw = createPublicKey(key).export({ format: "jwk" }).x as string;
  return { id: createHash("sha256").update(Buffer.from(raw, "base64url")).digest("hex"), publicKey: raw, key };
}

export interface SignInput { clientId: string; clientMode: string; role: string; scopes: readonly string[]; nonce: string; ts: number; platform: string; token?: string }

/** The `device` field of a connect request: signature payload v3, fields joined by "|" (auth.md); the shared token, when one is sent, is signed too. */
export function signChallenge(d: Device, s: SignInput): { id: string; publicKey: string; signature: string; signedAt: number; nonce: string } {
  const payload = ["v3", d.id, s.clientId, s.clientMode, s.role, s.scopes.join(","), String(s.ts), s.token ?? "", s.nonce, s.platform.toLowerCase(), ""].join("|");
  return { id: d.id, publicKey: d.publicKey, signature: sign(null, Buffer.from(payload), d.key).toString("base64url"), signedAt: s.ts, nonce: s.nonce };
}
