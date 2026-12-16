// A sync pack (task P10-003, design docs/design/P10-002-sync-crypto.md, section "A pack"). Pure: records and keys
// in, one text out, and back; no file, clock or network access, and nothing here sends a pack (Q21 waits for the
// board). The header is in clear and names only the version, the sender, the receiver, the log names with their
// sequence ranges, and the nonce. The records are encrypted with AES-256-GCM, the header as additional data, and
// the sender signs header and ciphertext with Ed25519. Opening checks the signature, then the receiver, then
// decrypts; any failure throws and nothing of the pack is used.
import { createCipheriv, createDecipheriv, randomBytes, sign, verify } from "node:crypto";
import type { KeyObject } from "node:crypto";
import type { SyncRecord } from "./sync-merge.ts";

export const PACK_VERSION = 1;
export const MAX_RECORDS = 10_000;
export const MAX_BYTES = 16 * 1024 * 1024;
const PEER = /^[a-f0-9]{64}$/;
const LOG = /^[a-z][a-z0-9-]{0,39}$/;

export interface PackHeader { v: 1; from: string; to: string; logs: Record<string, [number, number]>; nonce: string }
export interface PackKeys { packKey: Buffer; signKey: KeyObject }
export interface Pack { header: PackHeader; logs: Record<string, SyncRecord[]> }

const b64 = (b: Buffer): string => b.toString("base64");
const signed = (h: string, c: string, t: string): Buffer => Buffer.from(`${h}\n${c}\n${t}`, "utf8");

/** Seal the records of some logs for one peer. Throws above MAX_RECORDS or MAX_BYTES; split the change instead. */
export function sealPack(from: string, to: string, logs: Record<string, readonly SyncRecord[]>, keys: PackKeys, nonce: Buffer = randomBytes(12)): string {
  if (!PEER.test(from) || !PEER.test(to)) throw new Error("a peer id is 64 hex characters");
  if (keys.packKey.length !== 32 || nonce.length !== 12) throw new Error("a 32-byte pack key and a 12-byte nonce");
  const ranges: Record<string, [number, number]> = {};
  let count = 0;
  for (const [name, records] of Object.entries(logs)) {
    if (!LOG.test(name)) throw new Error(`not a log name: ${name}`);
    if (records.length === 0) continue;
    const seqs = records.map((r) => r.seq);
    ranges[name] = [Math.min(...seqs), Math.max(...seqs)];
    count += records.length;
  }
  if (count > MAX_RECORDS) throw new Error(`a pack holds at most ${MAX_RECORDS} records`);
  const header: PackHeader = { v: PACK_VERSION, from, to, logs: ranges, nonce: b64(nonce) };
  const h = JSON.stringify(header);
  const body = Buffer.from(JSON.stringify(logs), "utf8");
  if (body.length > MAX_BYTES) throw new Error("a pack holds at most 16 MiB");
  const cipher = createCipheriv("aes-256-gcm", keys.packKey, nonce);
  cipher.setAAD(Buffer.from(h, "utf8"));
  const c = b64(Buffer.concat([cipher.update(body), cipher.final()]));
  const t = b64(cipher.getAuthTag());
  const s = b64(sign(null, signed(h, c, t), keys.signKey));
  return JSON.stringify({ h, c, t, s });
}

/**
 * Open a pack meant for `me`, sent by the peer whose Ed25519 public key is `senderKey`. Throws on a bad
 * signature, a wrong receiver or sender, or any change to header or body.
 */
export function openPack(text: string, me: string, sender: { id: string; key: KeyObject }, packKey: Buffer): Pack {
  if (text.length > MAX_BYTES * 2) throw new Error("the pack is too large");
  let outer: unknown;
  try { outer = JSON.parse(text); } catch { throw new Error("not a pack"); }
  const o = outer as Record<string, unknown>;
  const { h, c, t, s } = o;
  if (typeof h !== "string" || typeof c !== "string" || typeof t !== "string" || typeof s !== "string") throw new Error("not a pack");
  if (!verify(null, signed(h, c, t), sender.key, Buffer.from(s, "base64"))) throw new Error("the signature does not match");
  const header = JSON.parse(h) as PackHeader;
  if (header.v !== PACK_VERSION) throw new Error("an unknown pack version");
  if (header.to !== me) throw new Error("the pack is for another device");
  if (header.from !== sender.id) throw new Error("the pack comes from another device");
  const decipher = createDecipheriv("aes-256-gcm", packKey, Buffer.from(header.nonce, "base64"));
  decipher.setAAD(Buffer.from(h, "utf8"));
  decipher.setAuthTag(Buffer.from(t, "base64"));
  let body: Buffer;
  try { body = Buffer.concat([decipher.update(Buffer.from(c, "base64")), decipher.final()]); } catch { throw new Error("the pack was changed"); }
  return { header, logs: JSON.parse(body.toString("utf8")) as Record<string, SyncRecord[]> };
}
