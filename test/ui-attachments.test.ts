import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAX_FILES_PER_MESSAGE, MAX_UPLOAD as SERVER_MAX, typeOf } from "../src/core/uploads.ts";
import { ACCEPT, checkFile, clearUploads, extOf, formatBytes, IMAGE_EXTS, kindOf, localNote, MAX_FILES, MAX_UPLOAD, readyIds, room, TEXT_EXTS, uploadFile } from "../ui/src/lib/attachments.ts";
import type { Chip } from "../ui/src/lib/attachments.ts";
import { isMessage, sendChat } from "../ui/src/lib/chat.ts";

test("the allowlist and the limits match src/core/uploads.ts", () => {
  assert.equal(MAX_UPLOAD, SERVER_MAX);
  assert.equal(MAX_FILES, MAX_FILES_PER_MESSAGE);
  const src = readFileSync(new URL("../src/core/uploads.ts", import.meta.url), "utf8");
  const texts = /const TEXTS = "([^"]+)"\.split/.exec(src)?.[1]?.split(" ") ?? [];
  const images = Object.keys(JSON.parse(/const IMAGES[^=]*= (\{[^}]*\})/.exec(src)?.[1]?.replace(/(\w+):/g, '"$1":') ?? "{}") as object);
  assert.deepEqual([...TEXT_EXTS].sort(), [...texts].sort());
  assert.deepEqual([...IMAGE_EXTS].sort(), [...images].sort());
  for (const e of [...IMAGE_EXTS, ...TEXT_EXTS, "pdf", "PDF", "exe", "svg", "zip", ""]) assert.equal(kindOf(`x.${e}`), typeOf(e)?.kind, e);
  assert.ok(ACCEPT.includes(".png") && ACCEPT.includes(".pdf"));
});

test("checkFile gives ok or a reason", () => {
  assert.deepEqual(checkFile({ name: "a.PNG", size: 5 }), { ok: true, kind: "image" });
  assert.deepEqual(checkFile({ name: "a.pdf", size: 5 }), { ok: true, kind: "file" });
  assert.deepEqual(checkFile({ name: "a.exe", size: 5 }), { ok: false, reason: "badType" });
  assert.deepEqual(checkFile({ name: "noext", size: 5 }), { ok: false, reason: "badType" });
  assert.deepEqual(checkFile({ name: "a.txt", size: 0 }), { ok: false, reason: "zero" });
  assert.deepEqual(checkFile({ name: "a.txt", size: MAX_UPLOAD + 1 }), { ok: false, reason: "tooBig" });
  assert.equal(checkFile({ name: "a.txt", size: MAX_UPLOAD }).ok, true);
  assert.equal(extOf("C:\\dir\\file.Tar.GZ"), "gz");
});

test("formatBytes", () => {
  assert.equal(formatBytes(12), "12 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(200 * 1024), "200 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
});

test("uploadFile posts the raw file and reads the answer", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const ok = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ upload: { id: "u1", name: "a b.txt", size: 3, kind: "text", mime: "text/plain" } }), { status: 201 }); }) as unknown as typeof fetch;
  const file = new File(["abc"], "a b.txt");
  const r = await uploadFile("s-1", file, ok);
  assert.deepEqual(r, { ok: true, upload: { id: "u1", name: "a b.txt", size: 3, kind: "text" } });
  assert.equal(seen?.url, "/api/chat/upload?session=s-1&name=a%20b.txt");
  assert.equal(seen?.init.credentials, "same-origin");
  assert.deepEqual(seen?.init.headers, { "content-type": "application/octet-stream" });
  assert.equal(seen?.init.body, file);
  const refused = (async () => new Response(JSON.stringify({ error: "this file type is not allowed" }), { status: 415 })) as unknown as typeof fetch;
  assert.deepEqual(await uploadFile("s", file, refused), { ok: false, why: "this file type is not allowed" });
  const down = (async () => { throw new Error("x"); }) as unknown as typeof fetch;
  assert.deepEqual(await uploadFile("s", file, down), { ok: false });
  const odd = (async () => new Response("{}", { status: 201 })) as unknown as typeof fetch;
  assert.equal((await uploadFile("s", file, odd)).ok, false);
});

test("clearUploads reads the count", async () => {
  const f = (async () => new Response('{"removed":4}', { status: 200 })) as unknown as typeof fetch;
  assert.deepEqual(await clearUploads(f), { ok: true, removed: 4 });
  const bad = (async () => new Response('{"error":"nope"}', { status: 403 })) as unknown as typeof fetch;
  assert.deepEqual(await clearUploads(bad), { ok: false, why: "nope" });
});

const chip = (over: Partial<Chip>): Chip => ({ key: "k", name: "a.png", size: 1, kind: "image", state: "done", id: "i", ...over });

test("chips: ids, room and the local-model notes", () => {
  const chips = [chip({ id: "a" }), chip({ key: "2", state: "uploading", id: undefined as never }), chip({ key: "3", state: "error", err: "badType" })];
  assert.deepEqual(readyIds(chips), ["a"]);
  assert.equal(room(chips), 3);
  assert.equal(room([]), MAX_FILES);
  assert.equal(localNote(chips, true, false), "noImages");
  assert.equal(localNote(chips, true, true), undefined);
  assert.equal(localNote(chips, false, false), undefined);
  assert.equal(localNote([chip({ kind: "file" })], true, true), "pdfLocal");
  assert.equal(localNote([chip({ kind: "image", state: "error" })], true, false), undefined);
});

test("files travel with the message", async () => {
  const msg = { id: "1", dir: "in", text: "x", at: "2026-12-13T10:00:00Z", files: [{ id: "u", name: "a.txt", size: 3, kind: "text" }] };
  assert.equal(isMessage(msg), true);
  assert.equal(isMessage({ ...msg, files: [{ id: 1 }] }), false);
  assert.equal(isMessage({ ...msg, files: "x" }), false);
  let body = "";
  const f = (async (_u: string, init: RequestInit) => { body = String(init.body); return new Response(JSON.stringify({ message: msg }), { status: 201 }); }) as unknown as typeof fetch;
  assert.equal((await sendChat("s", "hi", ["u"], f)).ok, true);
  assert.deepEqual(JSON.parse(body), { session: "s", text: "hi", files: ["u"] });
  await sendChat("s", "hi", [], f);
  assert.deepEqual(JSON.parse(body), { session: "s", text: "hi" });
});
