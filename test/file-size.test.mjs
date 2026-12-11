import assert from "node:assert/strict";
import { test } from "node:test";

import { countLines, MAXIMUM, TARGET, verdict } from "../scripts/file-size.mjs";

test("countLines counts newlines and a last line without one", () => {
  assert.equal(countLines(Buffer.from("")), 0);
  assert.equal(countLines(Buffer.from("a\nb\n")), 2);
  assert.equal(countLines(Buffer.from("a\nb")), 2);
  assert.equal(countLines(Buffer.from("a\r\nb\r\n")), 2);
});

test("countLines skips binary data", () => {
  assert.equal(countLines(Buffer.from([0x89, 0x50, 0x00, 0x0a])), null);
});

test("verdict follows the 600 target and the 800 maximum", () => {
  assert.equal(verdict(TARGET), "ok");
  assert.equal(verdict(TARGET + 1), "warn");
  assert.equal(verdict(MAXIMUM), "warn");
  assert.equal(verdict(MAXIMUM + 1), "error");
});
