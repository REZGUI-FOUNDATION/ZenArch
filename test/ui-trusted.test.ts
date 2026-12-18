// Task P4-063: the Trusted folders card reads the server's list and says its refusals in the UI language.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { folderProblem } from "../src/sensors/trusted-folders.mjs";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key } from "../ui/src/lib/i18n.ts";
import { addTrusted, fetchTrusted, parseTrusted, removeTrusted, trustedWhy } from "../ui/src/lib/trusted.ts";

const ar = (k: Key) => translate("ar", k);
const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("parseTrusted keeps well formed entries and refuses another shape", () => {
  assert.deepEqual(parseTrusted({ trusted: [{ entry: "/w/site", works: true }, { entry: 5, works: true }, { entry: "x" }, null], known: ["/w/a", 5] }), { trusted: [{ entry: "/w/site", works: true }], known: ["/w/a"], hook: null });
  assert.equal(parseTrusted({ trusted: [], known: [], hook: true })?.hook, true, "the hook state is kept");
  for (const bad of [null, "x", {}, { trusted: [] }, { known: [] }]) assert.equal(parseTrusted(bad), undefined);
});

test("add and remove send the folder with confirm: true", async () => {
  const seen: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => { seen.push(`${String(url)} ${init?.method} ${String(init?.body)}`); return new Response(JSON.stringify({ trusted: [], known: [] })); }) as typeof fetch;
  assert.deepEqual(await addTrusted("/w/site", f), { ok: true, view: { trusted: [], known: [], hook: null } });
  await removeTrusted("/w/site", f);
  assert.deepEqual(seen, ['/api/autonomy/trusted POST {"op":"add","folder":"/w/site","confirm":true}', '/api/autonomy/trusted POST {"op":"remove","folder":"/w/site","confirm":true}']);
});

test("a failure is never an empty list", async () => {
  assert.deepEqual(await fetchTrusted(reply(500, { error: "the autonomy rules are damaged" })), { ok: false, why: "the autonomy rules are damaged" });
  assert.deepEqual(await fetchTrusted(reply(404, "x")), { ok: false, why: "HTTP 404" });
  assert.deepEqual(await fetchTrusted(reply(200, {})), { ok: false });
  assert.deepEqual(await fetchTrusted((async () => { throw new Error("down"); }) as typeof fetch), { ok: false });
  assert.equal(trustedWhy(undefined, ar), ar("trusted.offline"));
});

test("every refusal of a folder that the server really sends is translated; other text is kept", () => {
  const places = { home: "/u", data: "/u/.zenarch" };
  const keys = new Map<string, Key>([["site", "trusted.why.path"], ["/", "trusted.why.drive"], ["/u", "trusted.why.home"], ["/u/.zenarch", "trusted.why.own"]]);
  for (const [folder, key] of keys) assert.equal(trustedWhy(folderProblem(folder, places), ar), ar(key), folder);
  assert.equal(trustedWhy("something else", ar), "something else");
});

test("the route's own refusals are translated too", () => {
  const route = readFileSync("src/server/trusted-route.ts", "utf8");
  for (const [why, key] of [["there is no such folder on this computer", "trusted.why.missing"], ["this folder is already in the list", "trusted.why.already"]] as const) {
    assert.ok(route.includes(`"${why}"`), why);
    assert.equal(trustedWhy(why, ar), ar(key));
  }
});
