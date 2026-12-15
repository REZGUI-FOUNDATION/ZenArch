import assert from "node:assert/strict";
import { test } from "node:test";
import { grow, keepLabels, labelY, MAX_GLYPH, MAX_TEXT, textBox, unitsPerPixel } from "../ui/src/lib/legible.ts";

test("legible: nothing grows at one pixel per unit or closer; past that glyphs and names grow, each up to its cap", () => {
  assert.deepEqual(grow(0.5), { glyph: 1, text: 1 });
  assert.deepEqual(grow(1), { glyph: 1, text: 1 });
  assert.deepEqual(grow(1.4), { glyph: 1.4, text: 1.4 });
  assert.deepEqual(grow(2.2), { glyph: MAX_GLYPH, text: 2.2 });
  assert.deepEqual(grow(9), { glyph: MAX_GLYPH, text: MAX_TEXT });
  assert.deepEqual(grow(Number.NaN), { glyph: 1, text: 1 }, "an unknown panel size draws at scale 1");
});

test("legible: units per pixel is the larger ratio, as SVG meet fits the view", () => {
  assert.equal(unitsPerPixel([0, 0, 1600, 900], 800, 600), 2);
  assert.equal(unitsPerPixel([0, 0, 800, 1200], 800, 400), 3);
  assert.equal(unitsPerPixel([0, 0, 800, 600], 0, 0), 1, "a panel not laid out yet");
});

test("legible: a name sits under its grown glyph", () => {
  assert.equal(labelY(17, 14, 1, 1), 31, "scale 1 keeps the old place");
  assert.equal(labelY(17, 14, 1.6, 2), 55.2);
});

test("legible: the loudest name wins an overlap, glyphs always stay, and input order does not matter", () => {
  const needs = textBox("needs", 0, 0, "demo-s2", 20, 2);
  const idle = textBox("idle", 30, 0, "demo-q8", 20, 5);
  const far = textBox("far", 400, 0, "demo-q1", 20, 5);
  const glyph = { key: "g:x", x: 0, y: 200, w: 40, h: 40, rank: 0, solid: true };
  const under = textBox("under", 0, 205, "blog", 20, 1);
  const kept = keepLabels([idle, far, needs, glyph, under]);
  assert.deepEqual([...kept].sort(), ["far", "g:x", "needs"], "solid boxes are kept and named");
  assert.deepEqual(keepLabels([under, glyph, needs, far, idle]), kept);
});
