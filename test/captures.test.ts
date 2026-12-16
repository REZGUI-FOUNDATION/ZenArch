// Task P6-070: the capture store, type checks by first bytes, size limits, label S2 or S3.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { captureFile, CaptureError, listCaptures, MAX_IMAGE, readCapture, saveCaptureFile, saveCaptureLink } from "../src/core/captures.ts";

const home = () => mkdtempSync(path.join(tmpdir(), "zenarch-captures-"));
const at = new Date(Date.UTC(2026, 11, 15, 10, 0));
const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
// The first bytes of short files written by ffmpeg (15/12/2026).
const voices: Record<string, number[]> = {
  "a.wav": [0x52, 0x49, 0x46, 0x46, 0x2e, 0x45, 0, 0, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20],
  "a.ogg": [0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0, 0, 0, 0, 0],
  "a.m4a": [0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20],
  "a.mp3": [0x49, 0x44, 0x33, 4, 0, 0, 0, 0],
  "b.mp3": [0xff, 0xfb, 0x50, 0xc4, 0, 0],
};
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof CaptureError ? e.status : -1;
  }
  return 0;
};

describe("capture store (P6-070)", () => {
  it("keeps a photo with S2 in its own owner-only folder, and reads it back", () => {
    const h = home();
    const c = saveCaptureFile(h, "photo", "../board.png", png, "pc", at);
    assert.deepEqual({ ...c, id: "" }, { id: "", kind: "photo", at: at.toISOString(), from: "pc", label: { level: "S2", reason: "capture" }, name: "board.png", size: png.length, mime: "image/png" });
    assert.deepEqual(readCapture(h, c.id), c);
    assert.deepEqual(readFileSync(captureFile(h, c)!), Buffer.from(png));
    assert.equal(path.dirname(captureFile(h, c)!), path.join(h, "captures", c.id));
    if (process.platform !== "win32") assert.equal(statSync(path.join(h, "captures", c.id)).mode & 0o777, 0o700);
    assert.equal(readCapture(h, "../x"), undefined);
  });

  it("accepts each voice type by its first bytes", () => {
    const h = home();
    for (const [name, bytes] of Object.entries(voices)) assert.equal(saveCaptureFile(h, "voice", name, Uint8Array.from(bytes), "pc", at).kind, "voice", name);
    assert.equal(listCaptures(h).length, Object.keys(voices).length);
  });

  it("keeps a HEIC photo by the brand in its first bytes, and refuses another kind of ftyp file (P6-111)", () => {
    const h = home();
    const box = (brand: string) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${brand}`, "latin1"), Buffer.alloc(8)]);
    assert.equal(saveCaptureFile(h, "photo", "IMG_1.HEIC", box("heic"), "pc", at).mime, "image/heic");
    assert.equal(saveCaptureFile(h, "screenshot", "b.heif", box("mif1"), "pc", at).mime, "image/heic");
    assert.equal(status(() => saveCaptureFile(h, "photo", "film.heic", box("isom"), "pc")), 415);
    assert.equal(status(() => saveCaptureFile(h, "photo", "IMG_1.jpg", box("heic"), "pc")), 415);
  });

  it("refuses a file whose bytes do not match its type (415), a big one (413) and an unknown source (400)", () => {
    const h = home();
    assert.equal(status(() => saveCaptureFile(h, "photo", "x.png", Uint8Array.from([1, 2, 3]), "pc")), 415);
    assert.equal(status(() => saveCaptureFile(h, "voice", "x.wav", png, "pc")), 415);
    assert.equal(status(() => saveCaptureFile(h, "photo", "x.gif", png, "pc")), 415);
    assert.equal(status(() => saveCaptureFile(h, "photo", "x.png", new Uint8Array(MAX_IMAGE + 1).fill(0x89), "pc")), 413);
    assert.equal(status(() => saveCaptureFile(h, "photo", "x.png", png, "agent:x")), 400);
    assert.deepEqual(listCaptures(h), []);
  });

  it("keeps a link and its note, never opened; a secret makes it S3 and is redacted", () => {
    const h = home();
    const phone = `phone:${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}`;
    const plain = saveCaptureLink(h, "https://example.com/a", "read later", phone, at);
    assert.deepEqual([plain.url, plain.note, plain.label.level, plain.from], ["https://example.com/a", "read later", "S2", phone]);
    const secret = saveCaptureLink(h, "https://example.com/b", `key ${fakeKey}`, "pc", at);
    assert.equal(secret.label.level, "S3");
    assert.ok(!JSON.stringify(listCaptures(h)).includes(fakeKey));
    assert.equal(status(() => saveCaptureLink(h, "file:///etc/passwd", undefined, "pc")), 400);
    assert.equal(status(() => saveCaptureLink(h, "https://example.com/c", "x".repeat(5000), "pc")), 413);
  });
});
