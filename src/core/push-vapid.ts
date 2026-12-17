// The VAPID key of this ZenArch for web push (task P6-007, design docs/design/P6-002-web-app-push.md; protocol:
// RFC 8292, https://www.rfc-editor.org/rfc/rfc8292). Made on this PC with node:crypto, kept in <home>/push/vapid.json
// with owner-only rights, never logged and never sent to the browser except its public half (the phone needs it to
// subscribe). The push service sees only the signed header, never a key of the user and never the content.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";

import { resolveInside } from "./paths.ts";

/** The `sub` claim: a project address, never the user's (RFC 8292 allows a mailto: or https: URI). */
export const VAPID_SUBJECT = "https://github.com/REZGUI-FOUNDATION/ZenArch";
/** The token lives 12 hours; RFC 8292 allows at most 24. */
export const TOKEN_TTL_S = 12 * 3600;

export interface Vapid { publicKey: string; privateKey: KeyObject }

export const b64url = (data: Buffer | string): string => Buffer.from(data).toString("base64url");

function publicOf(privateKey: KeyObject): string {
  const jwk = createPublicKey(privateKey).export({ format: "jwk" });
  return b64url(Buffer.concat([Buffer.from([4]), Buffer.from(String(jwk.x), "base64url"), Buffer.from(String(jwk.y), "base64url")]));
}

/** The key of this home: read from its file, or made now. A damaged file is replaced (phones then subscribe again). */
export function ensureVapid(home: string): Vapid {
  const file = resolveInside(home, "push/vapid.json");
  try {
    const doc = JSON.parse(readFileSync(file, "utf8")) as { v?: unknown; jwk?: unknown };
    if (doc.v === 1 && typeof doc.jwk === "object" && doc.jwk !== null) {
      const privateKey = createPrivateKey({ key: doc.jwk as never, format: "jwk" });
      return { publicKey: publicOf(privateKey), privateKey };
    }
  } catch {
    // silent: missing or damaged: make a new one below
  }
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  mkdirSync(resolveInside(home, "push"), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ v: 1, jwk: privateKey.export({ format: "jwk" }) })}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
  return { publicKey: publicOf(privateKey), privateKey };
}

/** The `Authorization` header for one push endpoint: `vapid t=<signed token>,k=<public key>`. */
export function vapidAuthorization(endpoint: string, vapid: Vapid, now: Date = new Date()): string {
  const header = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64url(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1000) + TOKEN_TTL_S, sub: VAPID_SUBJECT }));
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key: vapid.privateKey, dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64url(signature)},k=${vapid.publicKey}`;
}
