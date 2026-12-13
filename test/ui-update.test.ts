import assert from "node:assert/strict";
import { test } from "node:test";
import { parseUpdate, postInstall, postMode, showBanner } from "../ui/src/lib/update.ts";
import type { UpdateInfo } from "../ui/src/lib/update.ts";

const info = (over: Partial<UpdateInfo> = {}): UpdateInfo => ({ current: "0.1.0", latest: "0.2.0", mode: "notify", lastCheck: null, updateAvailable: true, ...over });

test("parseUpdate accepts the server shape and refuses anything else", () => {
  assert.deepEqual(parseUpdate(JSON.stringify(info())), info());
  assert.deepEqual(parseUpdate(JSON.stringify(info({ latest: null }))), info({ latest: null }));
  for (const bad of ["", "{oops", "[]", "null", JSON.stringify({ ...info(), mode: "on" }), JSON.stringify({ ...info(), updateAvailable: "yes" }), JSON.stringify({ current: "1" })]) {
    assert.equal(parseUpdate(bad), undefined, bad);
  }
});

test("the banner shows only in notify mode, for a newer version that was not dismissed", () => {
  assert.equal(showBanner(info(), null), true);
  assert.equal(showBanner(info(), "0.1.5"), true, "an older dismissed version does not hide a newer one");
  assert.equal(showBanner(info(), "0.2.0"), false);
  assert.equal(showBanner(info({ mode: "off" }), null), false);
  assert.equal(showBanner(info({ mode: "auto" }), null), false);
  assert.equal(showBanner(info({ updateAvailable: false }), null), false);
  assert.equal(showBanner(info({ latest: null }), null), false);
  assert.equal(showBanner(undefined, null), false);
});

test("postMode and postInstall send same-origin JSON and report the server's reason", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const answer = (status: number, body: string): typeof fetch => (async (url: string, init: RequestInit) => (seen.push({ url, init }), new Response(body, { status }))) as unknown as typeof fetch;
  assert.deepEqual(await postMode("auto", answer(200, "{}")), { ok: true });
  assert.equal(seen[0]?.url, "/api/update/mode");
  assert.equal(seen[0]?.init.method, "POST");
  assert.equal(seen[0]?.init.credentials, "same-origin");
  assert.deepEqual(seen[0]?.init.headers, { "content-type": "application/json" });
  assert.equal(seen[0]?.init.body, `{"mode":"auto"}`);
  assert.deepEqual(await postInstall(answer(500, `{"error":"npm exited with code 1"}`)), { ok: false, why: "npm exited with code 1" });
  assert.equal(seen[1]?.url, "/api/update/install");
  assert.deepEqual(await postInstall((async () => { throw new Error("down"); }) as typeof fetch), { ok: false });
});
