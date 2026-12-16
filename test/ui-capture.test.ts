import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { sortCapture, SortRefused } from "../src/core/capture-sort.ts";
import { CaptureError, MAX_IMAGE, MAX_VOICE, saveCaptureFile, saveCaptureLink } from "../src/core/captures.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { whyOf, whyWords } from "../ui/src/lib/why.ts";
import { fetchCaptures, keepFile, keepLink, MAX_MIB, opening, parseCaptures, projectChoices, sortInto, suggestionFor } from "../ui/src/lib/capture.ts";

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
  assert.deepEqual(await keepLink("x", "", reply(201, "{}")), { ok: false, why: "HTTP 200" });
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

test("the list: newest first, broken rows dropped, and only safe ways to open a capture (P6-111)", async () => {
  const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
  const at = (h: number) => `2026-12-16T0${h}:00:00.000Z`;
  const rows = parseCaptures({ captures: [
    { id: id(1), kind: "photo", at: at(1), name: "a.png", mime: "image/png", label: { level: "S2" }, suggestion: { project: "shop", why: "rule" } },
    { id: id(2), kind: "photo", at: at(2), name: "b.heic", mime: "image/heic", label: { level: "S2" }, project: "blog", suggestion: null },
    { id: id(3), kind: "link", at: at(3), url: "https://example.org/x", label: { level: "S2" } },
    { id: id(4), kind: "link", at: at(4), url: "javascript:alert(1)", label: { level: "S2" } },
    { id: id(5), kind: "link", at: at(5), url: "https://example.org/?k=x", label: { level: "S3" } },
    { id: id(6), kind: "voice", at: at(6), name: "n.mp3", mime: "audio/mpeg", label: { level: "S2" } },
    { id: id(7), kind: "photo", at: at(7), name: "odd.svg", mime: "image/svg+xml", label: { level: "S2" } },
    { id: "../x", kind: "photo", at: at(1) }, { id: id(8), kind: "page", at: at(1) }, null,
  ] });
  assert.deepEqual(rows.map((c) => c.id[0]), ["7", "6", "5", "4", "3", "2", "1"]);
  assert.deepEqual(rows.map((c) => opening(c)?.as), ["file", "file", undefined, undefined, "link", "file", "picture"]);
  assert.deepEqual([rows.at(-1)?.suggested, rows.at(-2)?.project], ["shop", "blog"]);
  assert.deepEqual(await fetchCaptures((async () => new Response("busy", { status: 429 })) as typeof fetch), { ok: false, why: "HTTP 429" });
});

test("every refusal of the server that the screen can cause has Arabic words (P6-111)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-ui-capture-"));
  const bytes = Uint8Array.from([1, 2, 3]);
  const tries: (() => unknown)[] = [
    () => saveCaptureFile(home, "photo", "x.gif", bytes, "pc"), () => saveCaptureFile(home, "photo", "x.png", new Uint8Array(0), "pc"),
    () => saveCaptureFile(home, "photo", "x.png", new Uint8Array(MAX_IMAGE + 1), "pc"), () => saveCaptureFile(home, "photo", "x.heic", bytes, "pc"),
    () => saveCaptureFile(home, "photo", "x.png", bytes, "elsewhere"), () => saveCaptureLink(home, "ftp://x", "", "pc"), () => saveCaptureLink(home, "https://x.org", 1, "pc"),
    () => saveCaptureLink(home, "https://x.org", "n".repeat(5000), "pc"), () => sortCapture(home, { kind: "human" }, ID, "shop"),
    () => sortCapture(home, { kind: "human" }, saveCaptureLink(home, "https://x.org", "", "pc").id, "a\nb"),
  ];
  const ar = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("ar", k, v);
  for (const run of tries) {
    assert.throws(run, (e) => {
      assert.ok(e instanceof CaptureError || e instanceof SortRefused, String(e));
      const words = whyWords(whyOf(e.status, { error: e.message, code: e.code }), ar);
      return words !== e.message && /[\u0600-\u06ff]/.test(words);
    });
  }
});
