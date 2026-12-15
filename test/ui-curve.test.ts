import assert from "node:assert/strict";
import { test } from "node:test";
import { BEND, control, curve, LAG, middle, side, SWAY } from "../ui/src/lib/curve.ts";
import { buildSim, pin, REST, settled, step } from "../ui/src/lib/springs.ts";

test("curve: at rest a link bends gently to one side; bend 0 is straight", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };
  assert.deepEqual(control(a, b), [50, 100 * BEND]);
  assert.deepEqual(control(a, b, 0), [50, 0]);
  assert.equal(curve(a, b, 0), "M0 0Q50 0 100 0");
  assert.deepEqual(middle(a, b), [50, 50 * BEND], "halfway along a quadratic: a quarter of each end, half the control");
});

test("curve: in motion the middle trails behind the moving ends, never further than SWAY of the length", () => {
  const a = { x: 0, y: 0, vx: 0, vy: -100 };
  const b = { x: 100, y: 0, vx: 0, vy: -100 };
  const [, cy] = control(a, b, 0);
  assert.equal(cy, 100 * LAG, "both ends go up, so the middle hangs below");
  const [, far] = control({ ...a, vy: -1e6 }, { ...b, vy: -1e6 }, 0);
  assert.ok(Math.abs(far - 100 * SWAY) < 1e-9, "a wild flick is capped");
});

test("curve: each link bends to its own side, the same every time, and links do not all bend one way (P1-084)", () => {
  assert.equal(side("s:a"), side("s:a"));
  const sides = new Set(["s:a", "s:b", "s:c", "s:d", "s:e", "s:f"].map(side));
  assert.deepEqual([...sides].sort(), [-1, 1]);
  const [, up] = control({ x: 0, y: 0 }, { x: 100, y: 0 }, -BEND);
  assert.equal(up, -100 * BEND, "a negative bend goes to the other side");
});

const points = [{ key: "c", x: 0, y: 0, r: 60 }, { key: "hub", x: 200, y: 0, r: 40 }, { key: "a", x: 300, y: 0, r: 30 }, { key: "b", x: 300, y: 80, r: 30 }];
const links: [string, string][] = [["c", "hub"], ["hub", "a"], ["hub", "b"]];

test("springs: bodies at their layout spots do not touch, so the layout is still the rest shape", () => {
  assert.ok(settled(step(buildSim(points, links), 1 / 60), new Set()));
});

test("springs: two bodies pushed onto one another part again and the map stops", () => {
  const sim = buildSim(points, links);
  const held = new Set<string>();
  pin(sim, "b", [300, 10], held); // on top of a
  pin(sim, "b", undefined, held);
  const B = sim.bodies[sim.index.get("b") ?? -1];
  const A = sim.bodies[sim.index.get("a") ?? -1];
  assert.ok(A && B);
  step(sim, 1 / 60, held);
  assert.ok(A.vy < 0, "a is pushed away from b");
  let frames = 0;
  let motion = Infinity;
  while (!settled(motion, held) && frames < 900) { motion = step(sim, 1 / 60, held); frames++; }
  assert.ok(motion < REST && frames < 900, `settled in ${frames} frames`);
  assert.ok(Math.hypot(B.x - A.x, B.y - A.y) > 60, "they end apart");
});

test("springs: the centre moves when dragged, the graph follows, and a flick keeps its speed on release", () => {
  const sim = buildSim(points, links);
  const held = new Set<string>();
  pin(sim, "c", [0, 0], held);
  for (let i = 1; i <= 10; i++) { pin(sim, "c", [i * 10, 0], held); step(sim, 1 / 60, held); }
  const C = sim.bodies[sim.index.get("c") ?? -1];
  const H = sim.bodies[sim.index.get("hub") ?? -1];
  assert.ok(C && H);
  assert.equal(C.x, 100, "the held centre stays at the pointer");
  assert.ok(H.x > 200, "the hub follows the centre");
  pin(sim, "c", undefined, held);
  assert.ok(C.vx > 0, "released with the pointer's speed");
  let frames = 0;
  while (!settled(step(sim, 1 / 60, held), held) && frames < 900) frames++;
  assert.ok(frames < 900 && Math.hypot(C.x, C.y) < 1, `the centre came home in ${frames} frames`);
});
