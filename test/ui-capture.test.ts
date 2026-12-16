import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_IMAGE, MAX_VOICE } from "../src/core/captures.ts";
import { keepFile, keepLink, MAX_MIB, projectChoices, sortInto, suggestionFor } from "../ui/src/lib/capture.ts";

const ID = "11111111-1111-4111-8111-111111111111";

test("the limits shown are the server's", () => {
  assert.deepEqual([MAX_MIB.photo, MAX_MIB.screenshot, MAX_MIB.voice].map((n) => n * 1024 * 1024), [MAX_IMAGE, MAX_IMAGE, MAX_VOICE]);
});

test("a file goes as raw bytes with its kind and name, a link as JSON, and the pick to the sort route", async () => {
  const seen: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push(`${init?.method ?? "GET"} ${String(url)} ${typeof init?.body === "string" ? init.body : init?.body === undefined ? "" : "bytes"}`);
    if (init?.method === undefined) return new Response(JSON.stringify({ captures: [{ id: "other", suggestion: { project: "blog" } }, { id: ID, suggestion: { project: "shop" } }] }));
    return new Response(JSON.stringify({ capture: { id: ID } }), { status: String(url).endsWith("/sort") ? 200 : 201 });
  }) as typeof fetch;
  assert.deepEqual(await keepFile("photo", new File(["x"], "my photo.jpg"), f), { ok: true, id: ID });
  assert.deepEqual(await keepLink(" https://example.org/a ", "", f), { ok: true, id: ID });
  await keepLink("https://example.org/a", " read it ", f);
  assert.equal(await suggestionFor(ID, f), "shop");
  assert.deepEqual(await sortInto(ID, "shop", f), { ok: true });
  assert.deepEqual(seen, [
    "POST /api/captures?kind=photo&name=my%20photo.jpg bytes",
    'POST /api/captures {"url":"https://example.org/a"}',
    'POST /api/captures {"url":"https://example.org/a","note":"read it"}',
    "GET /api/captures ",
    `POST /api/captures/sort {"id":"${ID}","project":"shop"}`,
  ]);
});

test("a refusal, an odd answer or no network is never a kept capture", async () => {
  const reply = (status: number, body: string) => (async () => new Response(body, { status })) as typeof fetch;
  assert.deepEqual(await keepLink("x", "", reply(400, '{"error":"a link is one http or https URL"}')), { ok: false, why: "a link is one http or https URL" });
  assert.deepEqual(await keepLink("x", "", reply(405, "Not allowed here.")), { ok: false, why: "HTTP 405" });
  assert.deepEqual(await keepLink("x", "", reply(201, "{}")), { ok: false, why: "unexpected answer" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.deepEqual(await keepLink("x", "", down), { ok: false, why: "offline" });
  assert.deepEqual(await sortInto(ID, "shop", down), { ok: false, why: "offline" });
  assert.equal(await suggestionFor(ID, down), undefined);
});

test("the suggestion comes first, each folder name once, and only folder names are shown", () => {
  assert.deepEqual(projectChoices("/work/shop", ["blog", "shop", undefined, "", "blog", "api"]), [
    { value: "/work/shop", label: "shop" }, { value: "blog", label: "blog" }, { value: "api", label: "api" },
  ]);
  assert.deepEqual(projectChoices("C:/work/my site/", []), [{ value: "C:/work/my site/", label: "my site" }]);
  assert.deepEqual(projectChoices(undefined, []), []);
  assert.equal(projectChoices(undefined, "abcdefghijkl".split("")).length, 8);
});
