import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSim, drop, pin, REST, settled, spots, step } from "../ui/src/lib/springs.ts";

const points = [{ key: "c", x: 0, y: 0, fixed: true }, { key: "hub", x: 100, y: 0 }, { key: "a", x: 200, y: 0 }, { key: "b", x: 200, y: 80 }];
const links: [string, string][] = [["c", "hub"], ["hub", "a"], ["hub", "b"], ["hub", "missing"]];
const run = (sim: ReturnType<typeof buildSim>, held: Set<string>, frames: number) => {
  let motion = 0;
  for (let i = 0; i < frames; i++) motion = step(sim, 1 / 60, held);
  return motion;
};

test("springs: at its layout spots the map is already at rest, so the loop never starts", () => {
  const sim = buildSim(points, links);
  assert.equal(sim.springs.length, 3, "a link to an unknown key is left out");
  assert.ok(settled(step(sim, 1 / 60), new Set()));
});

test("springs: a held node pulls its links; the linked nodes follow it", () => {
  const sim = buildSim(points, links);
  const held = new Set<string>();
  assert.ok(pin(sim, "a", [300, 0], held));
  run(sim, held, 20);
  const at = spots(sim);
  assert.deepEqual(at.get("a"), [300, 0], "the held node stays at the pointer");
  assert.ok((at.get("hub")?.[0] ?? 0) > 100, "the hub is pulled toward the held node");
  assert.ok((at.get("b")?.[0] ?? 0) > 200, "a node linked to the hub follows too");
  assert.deepEqual(at.get("c"), [0, 0], "the centre never moves");
  assert.equal(settled(step(sim, 1 / 60, held), held), false, "a held node keeps the loop alive");
});

test("springs: after the release everything settles back home and the motion falls under REST", () => {
  const sim = buildSim(points, links);
  const held = new Set<string>();
  pin(sim, "a", [320, 60], held);
  run(sim, held, 30);
  pin(sim, "a", undefined, held);
  let frames = 0;
  let motion = Infinity;
  while (!settled(motion, held) && frames < 600) { motion = step(sim, 1 / 60, held); frames++; }
  assert.ok(motion < REST && frames < 600, `settled in ${frames} frames`);
  for (const b of sim.bodies) assert.ok(Math.hypot(b.x - b.hx, b.y - b.hy) < 0.5, b.key);
});

test("springs: a slow frame is capped, so it never blows up", () => {
  const sim = buildSim(points, links);
  const held = new Set<string>();
  pin(sim, "a", [400, 0], held);
  pin(sim, "a", undefined, held);
  for (let i = 0; i < 50; i++) step(sim, 5, held);
  for (const b of sim.bodies) assert.ok(Number.isFinite(b.x) && Math.abs(b.x) < 1000, b.key);
});

test("springs: a rebuild keeps the places of known bodies and takes new layout spots as home", () => {
  const sim = buildSim(points, links);
  const held = new Set<string>();
  pin(sim, "a", [250, 10], held);
  const next = buildSim([...points.slice(0, 3), { key: "d", x: 0, y: 90 }], links, sim);
  assert.deepEqual(spots(next).get("a"), [250, 10]);
  assert.deepEqual(spots(next).get("d"), [0, 90]);
  assert.equal(next.index.has("b"), false);
  assert.equal(pin(next, "b", [0, 0], held), false, "an unknown key is not held");
});

test("springs: a new body starts on the body it hangs from, at rest, then settles on its own spot", () => {
  const a = buildSim([{ key: "hub", x: 0, y: 0 }], []);
  a.bodies[0]!.x = 5;
  const b = buildSim([{ key: "hub", x: 0, y: 0 }, { key: "kid", x: 100, y: 0 }], [["hub", "kid"]], a);
  assert.deepEqual([b.bodies[1]!.x, b.bodies[1]!.y, b.bodies[1]!.vx, b.bodies[1]!.hx], [5, 0, 0, 100]);
});

test("springs: a dropped body stays where it is dropped; the others settle home around it (P1-085)", () => {
  const sim = buildSim([{ key: "c", x: 0, y: 0 }, { key: "hub", x: 100, y: 0 }], [["c", "hub"]]);
  const held = new Set<string>();
  pin(sim, "c", [40, 30], held);
  pin(sim, "c", undefined, held);
  assert.deepEqual(drop(sim, "c"), [40, 30]);
  assert.equal(drop(sim, "nope"), undefined);
  const again = buildSim([{ key: "c", x: 40, y: 30 }, { key: "hub", x: 100, y: 0 }], [["c", "hub"]], sim); // the map rebuilds with the new home
  for (let i = 0; i < 600; i++) step(again, 1 / 60, held);
  const at = spots(again);
  assert.deepEqual(at.get("c")?.map(Math.round), [40, 30], "no spring back");
  assert.deepEqual(at.get("hub")?.map(Math.round), [100, 0], "the hub keeps its own spot, its link at rest");
});
