import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";

import { readTarGz, unsafePath } from "../src/core/tar-read.ts";

/** One ustar header and its data blocks, written here for the tests. */
function entry(name: string, data: string, type = "0"): Buffer {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100, "utf8");
  h.write("0000644\0", 100);
  h.write("0000000\0", 108);
  h.write("0000000\0", 116);
  h.write(`${Buffer.byteLength(data).toString(8).padStart(11, "0")}\0`, 124);
  h.write("00000000000\0", 136);
  h.write("        ", 148);
  h.write(type, 156);
  h.write("ustar\u000000", 257);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  const body = Buffer.alloc(Math.ceil(Buffer.byteLength(data) / 512) * 512);
  body.write(data);
  return Buffer.concat([h, body]);
}
const pax = (path: string): Buffer => {
  const rec = ` path=${path}\n`;
  let len = rec.length + 2;
  if (`${len}${rec}`.length !== len) len++;
  return entry("PaxHeader", `${len}${rec}`, "x");
};
const tgz = (...parts: Buffer[]): Buffer => gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));

describe("tar reader (P8-050)", () => {
  it("reads plain files and folders, with a pax long path", () => {
    const long = `package/${"a".repeat(120)}.js`;
    const got = readTarGz(tgz(entry("package/", "", "5"), entry("package/index.js", "export {};\n"), pax(long), entry("ignored", "x")));
    assert.ok(got.ok);
    assert.deepEqual(got.files.map((f) => [f.path, f.data.toString()]), [["package/index.js", "export {};\n"], [long, "x"]]);
  });

  it("refuses links, absolute paths and .. anywhere", () => {
    for (const [part, why] of [
      [entry("package/link", "", "2"), /a link or a special file/],
      [entry("package/hard", "", "1"), /a link or a special file/],
      [entry("/etc/passwd", "x"), /an absolute path/],
      [entry("package/../../x", "x"), /a path with \.\./],
      [pax("C:/x"), /an absolute path/],
    ] as const) {
      const got = readTarGz(tgz(entry("package/ok.js", "1"), part, entry("package/x", "")));
      assert.equal(got.ok, false);
      assert.match(got.ok ? "" : got.error, why);
    }
    assert.equal(unsafePath("package/a/./b.js"), undefined);
  });

  it("caps sizes and counts, and refuses a bad or cut file", () => {
    assert.match(String(Object(readTarGz(tgz(entry("a", "x".repeat(2000))), { maxUnpacked: 1000 })).error), /larger than/);
    assert.match(String(Object(readTarGz(tgz(entry("a", "1"), entry("b", "2")), { maxFiles: 1 })).error), /more than 1 files/);
    assert.match(String(Object(readTarGz(tgz(entry("a", "1"), entry("a", "2")))).error), /twice/);
    assert.match(String(Object(readTarGz(Buffer.from("not gzip"))).error), /not a gzip file/);
    const broken = Buffer.concat([entry("a", "1")]);
    broken[0] = 66;
    assert.match(String(Object(readTarGz(gzipSync(Buffer.concat([broken, Buffer.alloc(1024)])))).error), /bad header/);
    assert.match(String(Object(readTarGz(gzipSync(entry("a", "1")))).error), /no end marker/);
  });
});
