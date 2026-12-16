import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { openPack, sealPack } from "../src/core/sync-pack.ts";
import type { SyncRecord } from "../src/core/sync-merge.ts";

const a = generateKeyPairSync("ed25519");
const b = generateKeyPairSync("ed25519");
const idOf = (k: typeof a) => createHash("sha256").update(k.publicKey.export({ type: "spki", format: "der" })).digest("hex");
const A = idOf(a);
const B = idOf(b);
const packKey = randomBytes(32);
const rec = (seq: number): SyncRecord => ({ v: 1, seq, ts: `2026-12-15T10:00:0${seq}.000Z`, source: { kind: "human" }, op: "task.create", id: `t${seq}`, origin: A.slice(0, 16) });
const logs = { tasks: [rec(1), rec(2)], receipts: [] };

test("a sealed pack opens for its receiver with the same records; the header shows only ranges", () => {
  const text = sealPack(A, B, logs, { packKey, signKey: a.privateKey });
  const pack = openPack(text, B, { id: A, key: a.publicKey }, packKey);
  assert.deepEqual(pack.logs["tasks"], logs.tasks);
  assert.deepEqual(pack.header.logs, { tasks: [1, 2] });
  assert.ok(!text.includes("task.create"), "the records travel encrypted");
});

test("one changed byte, a wrong receiver, a wrong sender or a wrong key is refused", () => {
  const text = sealPack(A, B, logs, { packKey, signKey: a.privateKey });
  const o = JSON.parse(text) as { h: string; c: string; t: string; s: string };
  const flipped = Buffer.from(o.c, "base64");
  flipped[0] = (flipped[0] ?? 0) ^ 1;
  assert.throws(() => openPack(JSON.stringify({ ...o, c: flipped.toString("base64") }), B, { id: A, key: a.publicKey }, packKey), /signature/);
  assert.throws(() => openPack(JSON.stringify({ ...o, h: o.h.replace('"tasks"', '"tasko"') }), B, { id: A, key: a.publicKey }, packKey), /signature/);
  assert.throws(() => openPack(text, A, { id: A, key: a.publicKey }, packKey), /another device/);
  assert.throws(() => openPack(text, B, { id: B, key: b.publicKey }, packKey), /signature/);
  assert.throws(() => openPack(text, B, { id: A, key: a.publicKey }, randomBytes(32)), /changed/);
  assert.throws(() => openPack("{}", B, { id: A, key: a.publicKey }, packKey), /not a pack/);
});

test("bad peer ids and log names are refused when sealing", () => {
  assert.throws(() => sealPack("x", B, logs, { packKey, signKey: a.privateKey }), /peer id/);
  assert.throws(() => sealPack(A, B, { "../keys": [rec(1)] }, { packKey, signKey: a.privateKey }), /log name/);
});
