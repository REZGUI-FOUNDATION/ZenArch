// Task P6-007: the push switch of a paired phone. The browser calls (permission, subscribe) are for the real phone, P6-010.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureVapid } from "../src/core/push-vapid.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fetchPushKey, keyBytes, tellCockpit } from "../ui/src/lib/push.ts";
import { pushAr, pushEn } from "../ui/src/lib/i18n-push.ts";

test("keyBytes turns the VAPID public key into the 65 bytes of a P-256 point", () => {
  const key = ensureVapid(mkdtempSync(path.join(tmpdir(), "zen-ui-push-"))).publicKey;
  const bytes = keyBytes(key);
  assert.equal(bytes.length, 65);
  assert.equal(bytes[0], 4);
  assert.equal(Buffer.from(bytes).toString("base64url"), key);
});

test("fetchPushKey: a key from the phone listener; nothing from the PC cockpit or a bad answer", async () => {
  const key = ensureVapid(mkdtempSync(path.join(tmpdir(), "zen-ui-push-"))).publicKey;
  assert.equal(await fetchPushKey((async () => new Response(JSON.stringify({ key }), { status: 200 })) as typeof fetch), key);
  assert.equal(await fetchPushKey((async () => new Response("no", { status: 404 })) as typeof fetch), undefined);
  assert.equal(await fetchPushKey((async () => new Response(JSON.stringify({ key: "short" }), { status: 200 })) as typeof fetch), undefined);
  assert.equal(await fetchPushKey((async () => { throw new Error("down"); }) as typeof fetch), undefined);
});

test("tellCockpit posts the endpoint or off, and keeps the server's reason", async () => {
  let sent = "";
  const ok = (async (_u: string, init?: RequestInit) => { sent = String(init?.body); return new Response(JSON.stringify({ push: true }), { status: 200 }); }) as typeof fetch;
  assert.deepEqual(await tellCockpit({ endpoint: "https://fcm.googleapis.com/x" }, ok), { ok: true });
  assert.deepEqual(JSON.parse(sent), { endpoint: "https://fcm.googleapis.com/x" });
  assert.deepEqual(await tellCockpit({ off: true }, ok), { ok: true });
  const no = (async () => new Response(JSON.stringify({ error: "the push address must be an https address of a push service" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await tellCockpit({ endpoint: "http://x" }, no), { ok: false, why: "the push address must be an https address of a push service" });
  assert.deepEqual(await tellCockpit({ off: true }, (async () => { throw new Error("down"); }) as typeof fetch), { ok: false, why: "" });
});

test("words: Arabic has every key and keeps the placeholders", () => {
  for (const k of Object.keys(pushEn) as (keyof typeof pushEn)[]) {
    assert.ok(pushAr[k] !== "");
    assert.deepEqual(pushAr[k].match(/\{\w+\}/g)?.sort() ?? [], pushEn[k].match(/\{\w+\}/g)?.sort() ?? [], k);
  }
});
