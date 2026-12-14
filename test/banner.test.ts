// The terminal mark (P1-063): pure screen text, and runStart shows it only in a terminal.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { runStart, type StartDeps } from "../src/cli/background.ts";
import { banner, glyphs, paint, tickLine } from "../src/cli/banner.ts";

const g = glyphs("linux", {});
const plain = (s: string): string => s.replace(/\x1b\[[\d;]*m/g, "");

test("the mark: arc over three dots, name, version and tagline; same text at every depth", () => {
  const lines = plain(banner("0.1.0", 24, g)).split("\n");
  assert.equal(lines[1], "      ▄▄▄▄▄");
  assert.equal(lines[2], "    ▄▀     ▀▄    ZenArch 0.1.0");
  assert.equal(lines[3], "    ●   ●   ●    the human gateway to everything");
  for (const d of [1, 4, 8] as const) assert.equal(plain(banner("0.1.0", d, g)), plain(banner("0.1.0", 24, g)));
  assert.equal(banner("0.1.0", 1, g), plain(banner("0.1.0", 1, g)));
});

test("brand colours by depth; none at depth 1", () => {
  assert.equal(paint("x", "torii", 24), "\x1b[38;2;255;107;74mx\x1b[0m");
  assert.equal(paint("x", "ink", 8), "\x1b[38;5;255mx\x1b[0m");
  assert.equal(paint("x", "dim", 4), "\x1b[90mx\x1b[0m");
  assert.equal(paint("x", "torii", 1), "x");
});

test("tick: check mark in Windows Terminal and elsewhere, square root in the old Windows console", () => {
  assert.equal(glyphs("win32", {}).tick, "√");
  assert.equal(glyphs("win32", { WT_SESSION: "1" }).tick, "✓");
  assert.equal(glyphs("darwin", {}).tick, "✓");
  assert.equal(tickLine("Done", 1, g), "  ✓ Done");
});

let saved: string | undefined;
beforeEach(() => {
  saved = process.env["ZENARCH_HOME"];
  process.env["ZENARCH_HOME"] = mkdtempSync(path.join(tmpdir(), "zen-banner-"));
  process.env["ZENARCH_LANG"] = "en";
});
afterEach(() => {
  delete process.env["ZENARCH_LANG"];
  if (saved === undefined) delete process.env["ZENARCH_HOME"];
  else process.env["ZENARCH_HOME"] = saved;
});

function deps(screen: NonNullable<StartDeps["screen"]>): StartDeps {
  const info = { pid: 1, port: 3705, token: "t".repeat(40), version: "0.1.0" };
  return { find: async () => info, spawnServer: () => ({ exited: () => false }), open: () => undefined, firstRun: () => false, waitMs: 2000, screen };
}

test("a terminal start shows the mark, then tick lines", async () => {
  const out: string[] = [];
  const code = await runStart([], { out: (s) => void out.push(s), err: () => undefined }, deps(() => ({ depth: 1, glyphs: g, version: "0.1.0" })));
  assert.equal(code, 0);
  assert.match(out[0]!, /ZenArch 0\.1\.0/);
  assert.equal(out[1], "  ✓ ZenArch is open in your browser.");
});

test("no mark from a pipe, nor from the icon or autostart (--no-wait)", async () => {
  const out: string[] = [];
  const o = { out: (s: string) => void out.push(s), err: () => undefined };
  await runStart([], o, deps(() => undefined));
  assert.deepEqual(out, ["ZenArch is open in your browser."]);
  out.length = 0;
  let asked = false;
  const d = deps(() => ((asked = true), { depth: 1, glyphs: g, version: "0.1.0" }));
  await runStart(["--no-wait"], o, { ...d, find: async () => undefined });
  assert.equal(asked, false);
  assert.deepEqual(out, []);
});
