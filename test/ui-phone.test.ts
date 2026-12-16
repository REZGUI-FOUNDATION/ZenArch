import assert from "node:assert/strict";
import { test } from "node:test";
import { PHONE_REASONS, phoneReason } from "../src/core/phone.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { whyEn } from "../ui/src/lib/i18n-why.ts";
import { whyOf, whyWords } from "../ui/src/lib/why.ts";
import { cleanPath, getPhone, hostPort, newPairCode, pairUrl, setPhoneTls, parsePhoneView, revokePhone, setPhoneAccess } from "../ui/src/lib/phone.ts";

const view = { settings: { on: false, port: 3701 }, addresses: ["192.168.1.5"], phones: [{ id: "p1", name: "Ana", paired: "2026-12-16T10:00:00Z" }, { id: 2 }, null], listening: false, secure: false };
const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("the view keeps good phones, drops broken rows, and never needs a token", () => {
  const v = parsePhoneView(view)!;
  assert.deepEqual(v.phones.map((p) => p.id), ["p1"]);
  assert.equal(v.settings.on, false);
  assert.equal(v.settings.address, undefined);
  for (const bad of [null, {}, { settings: { on: "yes", port: 1 }, addresses: [], phones: [] }, { ...view, phones: "x" }]) assert.equal(parsePhoneView(bad), undefined);
});

test("the address to type: https with a certificate, brackets around IPv6 (P6-109)", () => {
  assert.equal(pairUrl(false, "192.168.1.5", 3701), "http://192.168.1.5:3701/pair");
  assert.equal(pairUrl(true, "fd00::5", 3701), "https://[fd00::5]:3701/pair");
  assert.equal(hostPort("fd00::5", 3701), "[fd00::5]:3701");
});

test("the routes: read, turn on with an address, turn off, a pairing code, a revoke", async () => {
  const seen: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push(`${String(url)} ${init?.method ?? "GET"} ${init?.body ?? ""}`);
    const u = String(url);
    return new Response(JSON.stringify(u.endsWith("/code") ? { code: "12345678", expires: "2026-12-16T10:05:00Z" } : u.endsWith("/revoke") ? { phone: { id: "p1" } } : view));
  }) as typeof fetch;
  assert.equal((await getPhone(f)).ok, true);
  assert.equal((await setPhoneAccess({ on: true, address: "192.168.1.5" }, f)).ok, true);
  assert.equal((await setPhoneAccess({ on: false }, f)).ok, true);
  assert.deepEqual(await newPairCode(f), { ok: true, value: { code: "12345678", expires: "2026-12-16T10:05:00Z" } });
  assert.deepEqual(await revokePhone("p1", f), { ok: true, value: true });
  assert.deepEqual(seen.map((s) => s.split(" ").slice(0, 2).join(" ")), ["/api/phone GET", "/api/phone POST", "/api/phone POST", "/api/phone/code POST", "/api/phone/revoke POST"]);
  assert.match(seen[1]!, /"on":true,"address":"192.168.1.5"/);
});

test("a refusal keeps the server's reason; a broken answer or a dead network is a failure", async () => {
  assert.deepEqual(await setPhoneAccess({ on: true, address: "8.8.8.8" }, answer(400, { error: "only a private-network address is allowed" })), { ok: false, why: "only a private-network address is allowed" });
  assert.deepEqual(await getPhone(answer(200, { nope: 1 })), { ok: false, why: "HTTP 200" });
  assert.deepEqual(await newPairCode(answer(500, {})), { ok: false, why: "HTTP 500" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.deepEqual(await revokePhone("p1", down), { ok: false, why: "offline" });
});

test("the certificate paths: pasted quotes go, null clears both, and the view keeps them (P6-110)", async () => {
  assert.equal(cleanPath(' "C:/certs/pc.pem" '), "C:/certs/pc.pem");
  const sent: string[] = [];
  const f = (async (_u: string, init?: RequestInit) => { sent.push(String(init?.body)); return new Response(JSON.stringify({ ...view, settings: { on: false, port: 3701, cert: "/a", key: "/b" } })); }) as typeof fetch;
  const r = await setPhoneTls({ cert: '"/a"', key: "/b " }, f);
  assert.ok(r.ok && r.value.settings.cert === "/a" && r.value.settings.key === "/b");
  await setPhoneTls(null, f);
  assert.deepEqual(sent.map((s) => JSON.parse(s)), [{ cert: "/a", key: "/b", confirm: true }, { cert: null, key: null, confirm: true }]);
});

test("every reason of the server has words in both languages; a status has too (P6-110)", () => {
  const ar = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("ar", k, v);
  for (const [code, sentence] of Object.entries(PHONE_REASONS)) {
    assert.equal(phoneReason(sentence), code);
    assert.ok(`why.${code}` in whyEn, code);
    assert.match(whyWords(whyOf(400, { error: sentence, code }), ar), /[\u0600-\u06ff]/);
  }
  assert.match(whyWords(whyOf(429, undefined), ar), /انتظر/);
  assert.match(whyWords(whyOf(500, {}), ar), /500/);
  assert.equal(whyWords("a sentence with no code", ar), "a sentence with no code");
});
