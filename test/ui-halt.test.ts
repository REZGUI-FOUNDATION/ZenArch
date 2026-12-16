import assert from "node:assert/strict";
import { test } from "node:test";
import { getHalt, haltNow, parseHalt, resumeNow } from "../ui/src/lib/halt.ts";

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("parseHalt accepts only a boolean halted", () => {
  assert.equal(parseHalt({ halted: true }), true);
  assert.equal(parseHalt({ halted: false }), false);
  for (const bad of [null, "x", {}, { halted: "true" }, { halted: 1 }]) assert.equal(parseHalt(bad), undefined);
});

test("stop and resume post confirm: true to their routes and read the server's answer", async () => {
  const seen: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => { seen.push(`${String(url)} ${init?.method} ${init?.body}`); return new Response(JSON.stringify({ halted: String(url).endsWith("halt") })); }) as typeof fetch;
  assert.deepEqual(await haltNow(f), { ok: true, halted: true });
  assert.deepEqual(await resumeNow(f), { ok: true, halted: false });
  assert.deepEqual(seen, ['/api/halt POST {"confirm":true}', '/api/resume POST {"confirm":true}']);
  assert.deepEqual(await getHalt(f), { ok: true, halted: true });
  assert.deepEqual(await getHalt(reply(200, { halted: true, resumeOnPc: true })), { ok: true, halted: true, resumeOnPc: true }, "a paired phone (P6-018)");
});

test("a failed request is never a stopped state: server error, odd body, network down", async () => {
  assert.deepEqual(await haltNow(reply(500, { error: "disk full" })), { ok: false, why: "disk full" });
  assert.deepEqual(await haltNow(reply(403, {})), { ok: false, why: "HTTP 403" });
  assert.deepEqual(await haltNow(reply(200, { ok: true })), { ok: false, why: "unexpected answer" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.deepEqual(await haltNow(down), { ok: false, why: "offline" });
  assert.deepEqual(await resumeNow(down), { ok: false, why: "offline" });
});
