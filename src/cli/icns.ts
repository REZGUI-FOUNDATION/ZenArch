// A tiny Apple icon (.icns) writer for the macOS ZenArch.app (P1-016, #182). Our own code, no dependency.
// Layout: "icns" + total file length (uint32, big-endian), then entries: OSType + entry length
// (uint32, big-endian, the 8-byte entry header included) + data. Entries may hold PNG data:
// ic08 is 256x256 (macOS 10.5+), ic13 is 128x128@2x, also 256x256 pixels (macOS 10.8+).

/** Width and height from a PNG's IHDR chunk; undefined if the bytes are not a PNG. Pure. */
export function pngSize(png: Uint8Array): { width: number; height: number } | undefined {
  const b = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString("latin1", 12, 16) !== "IHDR") return undefined;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** Builds an .icns file from (OSType, data) entries. Pure. */
export function icns(entries: { type: string; data: Uint8Array }[]): Buffer {
  const parts = entries.map(({ type, data }) => {
    if (!/^[\x20-\x7e]{4}$/.test(type)) throw new Error(`bad icns type: ${type}`);
    const head = Buffer.alloc(8);
    head.write(type, 0, "latin1");
    head.writeUInt32BE(8 + data.byteLength, 4);
    return Buffer.concat([head, data]);
  });
  const head = Buffer.alloc(8);
  head.write("icns", 0, "latin1");
  head.writeUInt32BE(8 + parts.reduce((n, p) => n + p.length, 0), 4);
  return Buffer.concat([head, ...parts]);
}

/** The ZenArch.app icon from our 256x256 brand PNG. Throws if the PNG is not 256x256. Pure. */
export function appIcns(png: Uint8Array): Buffer {
  const size = pngSize(png);
  if (size?.width !== 256 || size.height !== 256) throw new Error("the app icon needs a 256x256 PNG");
  return icns([
    { type: "ic08", data: png },
    { type: "ic13", data: png },
  ]);
}
