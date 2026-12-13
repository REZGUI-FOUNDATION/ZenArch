import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, test } from "node:test";
import { appendInbox, readLink, readMessages, writeLink } from "../src/core/chat.ts";
import { clearUploads, listUploads, readUpload, safeName, saveUpload, typeOf, UploadError } from "../src/core/uploads.ts";
import { channelPump } from "../src/mcp/channel.ts";
import { serveStdio } from "../src/mcp/stdio.ts";
import { makeTools } from "../src/mcp/tools.ts";
import { auditView } from "../src/server/audit-route.ts";
import { chatRoute } from "../src/server/chat-route.ts";
import { startServer } from "../src/server/http.ts";
import { uploadRoute } from "../src/server/upload-route.ts";
import { call, PNG } from "./upload-helpers.ts";
import type { Res } from "./upload-helpers.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-up-"));

describe("uploads core", () => {
  test("safeName keeps the base name and extension, strips bad characters, caps at 100", () => {
    assert.equal(safeName("..\\..\\evil/dir/a<b>:c|d?.txt"), "abcd.txt");
    assert.equal(safeName("  my   report \u0001.md "), "my report .md".replace(" .", " ."));
    assert.equal(safeName(""), "file");
    assert.equal(safeName("..."), "file");
    assert.equal(safeName("a".repeat(300) + ".json").length, 100);
    assert.ok(safeName("a".repeat(300) + ".json").endsWith(".json"));
  });

  test("the allowlist maps extensions to kind and mime; anything else is refused", () => {
    assert.deepEqual(typeOf("PNG"), { kind: "image", mime: "image/png" });
    assert.equal(typeOf("ts")?.kind, "text");
    assert.equal(typeOf("pdf")?.kind, "file");
    for (const bad of ["exe", "svg", "zip", "docx", ""]) assert.equal(typeOf(bad), undefined, bad);
    const home = tmp();
    try {
      assert.throws(() => saveUpload(home, "s1", "run.exe", Buffer.from("x")), (e: unknown) => e instanceof UploadError && e.status === 415);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("magic bytes for images, UTF-8 without NUL for text, %PDF for pdf", () => {
    const home = tmp();
    try {
      assert.equal(saveUpload(home, "s1", "a.png", PNG).kind, "image");
      assert.equal(saveUpload(home, "s1", "a.jpg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1])).mime, "image/jpeg");
      assert.equal(saveUpload(home, "s1", "a.gif", Buffer.from("GIF89a....")).kind, "image");
      assert.equal(saveUpload(home, "s1", "a.webp", Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")])).kind, "image");
      assert.equal(saveUpload(home, "s1", "a.pdf", Buffer.from("%PDF-1.7 x")).kind, "file");
      assert.throws(() => saveUpload(home, "s1", "fake.png", Buffer.from("not a png")), UploadError);
      assert.throws(() => saveUpload(home, "s1", "a.txt", Buffer.from([0x61, 0, 0x62])), UploadError);
      assert.throws(() => saveUpload(home, "s1", "a.txt", Buffer.from([0xc3, 0x28])), UploadError);
      assert.throws(() => saveUpload(home, "s1", "a.pdf", Buffer.from("hello")), UploadError);
      assert.throws(() => saveUpload(home, "s1", "a.txt", Buffer.alloc(0)), UploadError);
      assert.equal(saveUpload(home, "s1", "ok.txt", Buffer.from("héllo", "utf8")).kind, "text");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("save, read, list and clear; sidecar has no content; modes are owner-only on POSIX", () => {
    const home = tmp();
    try {
      const u = saveUpload(home, "s1", "dir/notes.md", Buffer.from("# secret body"));
      assert.equal(u.name, "notes.md");
      assert.ok(path.basename(u.path).startsWith(`${u.id}-notes.md`));
      assert.equal(readFileSync(u.path, "utf8"), "# secret body");
      const sidecar = readFileSync(path.join(path.dirname(u.path), `${u.id}.json`), "utf8");
      assert.ok(!sidecar.includes("secret body"));
      assert.deepEqual(readUpload(home, "s1", u.id), u);
      assert.equal(readUpload(home, "s2", u.id), undefined);
      assert.equal(readUpload(home, "s1", "../x"), undefined);
      assert.equal(readUpload(home, "s1", "00000000-0000-4000-8000-000000000000"), undefined);
      saveUpload(home, "_local", "b.txt", Buffer.from("b"));
      assert.equal(listUploads(home, "s1").length, 1);
      if (process.platform !== "win32") {
        assert.equal(statSync(u.path).mode & 0o777, 0o600);
        assert.equal(statSync(path.dirname(u.path)).mode & 0o777, 0o700);
      }
      assert.equal(clearUploads(home, "s1"), 1);
      assert.equal(listUploads(home, "s1").length, 0);
      assert.equal(listUploads(home, "_local").length, 1);
      assert.equal(clearUploads(home), 1);
      assert.equal(listUploads(home, "_local").length, 0);
      assert.equal(clearUploads(home), 0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("upload route and chat with files", () => {
  test("201 without a path, 415, 413, 403, 401, audit without name; chat files reach the channel", async () => {
    const home = tmp();
    const s = await startServer({ home, port: 0, token: "tok", routes: [chatRoute(home), uploadRoute(home)] });
    const ok = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
    const up = (name: string, body: Buffer, h: Record<string, string> = { ...ok, "content-type": "application/octet-stream" }, session = "s1"): Promise<Res> =>
      call(s.port, "POST", `/api/chat/upload?session=${session}&name=${encodeURIComponent(name)}`, h, body);
    const json = (p: string, b: unknown): Promise<Res> => call(s.port, "POST", p, { ...ok, "content-type": "application/json" }, JSON.stringify(b));
    try {
      const r = await up("My Notes.md", Buffer.from("top secret text"));
      assert.equal(r.status, 201);
      const { upload } = JSON.parse(r.body) as { upload: Record<string, unknown> };
      assert.deepEqual(Object.keys(upload).sort(), ["id", "kind", "mime", "name", "size"]);
      assert.ok(!r.body.includes(home) && !r.body.includes("path"));
      assert.equal((await up("a.exe", Buffer.from("x"))).status, 415);
      assert.equal((await up("a.txt", Buffer.alloc(10 * 1024 * 1024 + 1, 0x61))).status, 413);
      const { origin: _o, ...noOrigin } = ok;
      assert.equal((await up("a.txt", Buffer.from("x"), { ...noOrigin, "content-type": "application/octet-stream" })).status, 403);
      const { "x-zenarch-token": _t, ...noToken } = ok;
      assert.equal((await up("a.txt", Buffer.from("x"), { ...noToken, "content-type": "application/octet-stream" })).status, 401);
      assert.equal((await up("a.txt", Buffer.from("x"), { ...ok, "content-type": "text/plain" })).status, 415);
      assert.equal((await up("a.txt", Buffer.from("x"), undefined, "../x")).status, 400);
      const audit = auditView(home).entries.filter((e) => e.action === "chat.upload");
      assert.equal(audit.length, 1);
      assert.ok(!JSON.stringify(audit).includes("Notes") && !JSON.stringify(audit).includes("secret"));

      // chat: files reach the inbox as metadata and the channel as local paths
      writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/pre", startedAt: new Date().toISOString() });
      assert.equal((await json("/api/chat", { session: "s1", text: "see", files: ["00000000-0000-4000-8000-000000000000"] })).status, 400);
      assert.equal((await json("/api/chat", { session: "s1", text: "see", files: Array(6).fill(String(upload["id"])) })).status, 400);
      const sent = await json("/api/chat", { session: "s1", text: "see", files: [upload["id"]] });
      assert.equal(sent.status, 201);
      const msg = JSON.parse(sent.body).message as { files: Record<string, unknown>[] };
      assert.deepEqual(msg.files, [{ id: upload["id"], name: "My Notes.md", size: 15, kind: "text" }]);
      assert.deepEqual(readMessages(home, "s1")[0]!.files, msg.files);
      assert.equal(auditView(home).entries.filter((e) => e.action === "chat.send").length, 1);

      const input = new PassThrough();
      const output = new PassThrough();
      let out = "";
      output.on("data", (d: Buffer) => (out += d.toString()));
      const done = serveStdio(makeTools(home, "9.9.9", "s1"), input, output, channelPump(home, "s1", "/w"));
      input.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
      for (let i = 0; i < 100 && readLink(home, "s1")?.cwd !== "/w"; i++) await new Promise((res) => setTimeout(res, 50));
      appendInbox(home, "s1", "plain");
      const withFile = appendInbox(home, "s1", "with file", undefined, msg.files as never);
      for (let i = 0; i < 100 && !out.includes("with file"); i++) await new Promise((res) => setTimeout(res, 50));
      const contents = out.split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { params: { content: string } }).params.content);
      assert.ok(withFile.id);
      const file = readUpload(home, "s1", String(upload["id"]))!;
      assert.equal(contents.at(-1), `with file\n\nAttached files (local paths, read them with your file tools):\n- ${file.path}`);
      input.end();
      await done;

      assert.equal((await json("/api/chat/uploads/clear", { session: "../x" })).status, 400);
      const cleared = await json("/api/chat/uploads/clear", { session: "s1" });
      assert.deepEqual(JSON.parse(cleared.body), { removed: 1 });
      assert.equal(auditView(home).entries.filter((e) => e.action === "chat.uploads.clear").length, 1);
      assert.equal((await json("/api/chat", { session: "s1", text: "again", files: [upload["id"]] })).status, 400);
    } finally {
      await s.close();
      rmSync(home, { recursive: true, force: true });
    }
  });
});
