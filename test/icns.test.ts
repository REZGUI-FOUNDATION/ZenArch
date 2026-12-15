// The macOS app icon writer (P1-016, #182): file layout of the .icns and the Info.plist key.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appIcns, icns, pngSize } from "../src/cli/icns.ts";
import { iconFile, macInfoPlist } from "../src/cli/shortcut.ts";

test("icns: magic, big-endian lengths that include the 8-byte headers, entries in order", () => {
  const a = Buffer.from([1, 2, 3]);
  const b = Buffer.from([4, 5]);
  const f = icns([
    { type: "ic08", data: a },
    { type: "ic13", data: b },
  ]);
  assert.equal(f.toString("latin1", 0, 4), "icns");
  assert.equal(f.readUInt32BE(4), f.length);
  assert.equal(f.length, 8 + (8 + 3) + (8 + 2));
  assert.equal(f.toString("latin1", 8, 12), "ic08");
  assert.equal(f.readUInt32BE(12), 11);
  assert.deepEqual([...f.subarray(16, 19)], [1, 2, 3]);
  assert.equal(f.toString("latin1", 19, 23), "ic13");
  assert.equal(f.readUInt32BE(23), 10);
  assert.deepEqual([...f.subarray(27)], [4, 5]);
  assert.throws(() => icns([{ type: "ic8", data: a }]));
});

test("the brand PNG is 256x256 and becomes an ic08 + ic13 app icon", () => {
  const png = readFileSync(iconFile("png"));
  assert.deepEqual(pngSize(png), { width: 256, height: 256 });
  const f = appIcns(png);
  assert.equal(f.readUInt32BE(4), f.length);
  assert.equal(f.toString("latin1", 8, 12), "ic08");
  assert.equal(f.readUInt32BE(12), 8 + png.length);
  assert.ok(f.subarray(16, 16 + png.length).equals(png));
  assert.equal(f.toString("latin1", 16 + png.length, 20 + png.length), "ic13");
  assert.equal(pngSize(Buffer.from("not a png at all, long enough")), undefined);
  assert.throws(() => appIcns(Buffer.from("not a png at all, long enough")), /256x256/);
});

test("Info.plist names the icon file", () => {
  assert.match(macInfoPlist(), /<key>CFBundleIconFile<\/key><string>ZenArch<\/string>/);
  assert.match(macInfoPlist(), /<key>CFBundleExecutable<\/key><string>ZenArch<\/string>/);
});
