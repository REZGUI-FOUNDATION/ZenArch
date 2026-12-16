// The guardian row in Settings (P6-093): the server's answer, the change with a confirm, and the words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchGuardian, parseGuardian, saveGuardian } from "../ui/src/lib/guardian.ts";
import { guardianAr, guardianEn } from "../ui/src/lib/i18n-guardian.ts";

test("parseGuardian takes the server's answer and nothing else", () => {
  assert.deepEqual(parseGuardian({ on: true, guarded: false, last: null }), { on: true, guarded: false, plugins: true, last: null });
  assert.equal(parseGuardian({ on: true, guarded: true, plugins: false, last: null })?.plugins, false);
  assert.deepEqual(parseGuardian({ on: true, guarded: true, last: { at: "2026-12-16T10:00:00.000Z", cause: "crashed" } })?.last?.cause, "crashed");
  assert.equal(parseGuardian({ on: "yes", guarded: true }), undefined);
  assert.equal(parseGuardian(null), undefined);
});

test("a change is sent with a confirm; a refusal and a silent server are told apart", async () => {
  let sent = "";
  const ok = (async (_u: string, init?: RequestInit) => { sent = String(init?.body); return Response.json({ on: false, guarded: true, last: null }); }) as typeof fetch;
  assert.deepEqual(await saveGuardian(false, ok), { on: false, guarded: true, plugins: true, last: null });
  assert.deepEqual(JSON.parse(sent), { on: false, confirm: true });
  assert.deepEqual(await saveGuardian(true, (async () => Response.json({ error: "everything is stopped: resume first" }, { status: 409 })) as typeof fetch), { why: "everything is stopped: resume first" });
  const down = (async () => { throw new Error("down"); }) as typeof fetch;
  assert.deepEqual(await saveGuardian(true, down), { why: "" });
  assert.equal(await fetchGuardian(down), undefined);
});

test("words: Arabic has every key and keeps the placeholders", () => {
  for (const k of Object.keys(guardianEn) as (keyof typeof guardianEn)[]) {
    assert.ok(guardianAr[k] !== "");
    assert.deepEqual(guardianAr[k].match(/\{\w+\}/g) ?? [], guardianEn[k].match(/\{\w+\}/g) ?? [], k);
  }
});
