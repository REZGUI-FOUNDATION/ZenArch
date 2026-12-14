import assert from "node:assert/strict";
import { test } from "node:test";
import { angleAt, norm, northAt, turn, turnView, turnedBox } from "../ui/src/lib/rotate.ts";
import { SHORTCUTS } from "../ui/src/lib/welcome.ts";

const near = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} != ${b}`);

test("rotate: angles stay in (-180, 180]", () => {
  assert.deepEqual([norm(0), norm(190), norm(-190), norm(540), norm(-180), norm(360)], [0, -170, 170, 180, 180, 0]);
});

test("rotate: a turn is clockwise on screen and turning back undoes it", () => {
  const [x, y] = turn(10, 0, 90); // east goes south (SVG y grows down)
  near(x, 0); near(y, 10);
  const [bx, by] = turn(...turn(3, -7, 37), -37);
  near(bx, 3); near(by, -7);
  near(angleAt(0, 0, 0, 5), 90);
});

test("rotate: the point in the middle of the view stays in the middle after a turn", () => {
  const view: [number, number, number, number] = [100, -50, 400, 300];
  const mid: [number, number] = [view[0] + view[2] / 2, view[1] + view[3] / 2];
  // The content point under the middle: turn the screen middle back by the current turn.
  for (const [rot, d] of [[0, 30], [45, -100], [170, 25]] as const) {
    const under = turn(mid[0], mid[1], -rot);
    const next = turnView(view, d);
    const [sx, sy] = turn(under[0], under[1], rot + d); // where that content point is drawn now
    near(sx, next[0] + next[2] / 2); near(sy, next[1] + next[3] / 2);
    near(next[2], view[2]); near(next[3], view[3]);
  }
});

test("rotate: fit holds every corner of the map once turned", () => {
  const box = { x: -300, y: -200, w: 700, h: 400 };
  for (const rot of [0, 30, 90, -135]) {
    const [x, y, w, h] = turnedBox(box, rot);
    for (const [px, py] of [[box.x, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h], [box.x + box.w, box.y]] as const) {
      const [sx, sy] = turn(px, py, rot);
      assert.ok(sx >= x - 1e-9 && sx <= x + w + 1e-9 && sy >= y - 1e-9 && sy <= y + h + 1e-9, `${rot}`);
    }
  }
  assert.deepEqual(turnedBox(box, 0).map(Math.round), [-300, -200, 700, 400]);
});

test("rotate: back to north eases out along the short way and ends exactly at north", () => {
  near(northAt(90, 0), 90);
  assert.equal(northAt(90, 1), 0);
  assert.equal(northAt(90, 2), 0);
  assert.ok(northAt(90, 0.5) < 45, "eased out: most of the turn happens early");
  assert.ok(northAt(350, 0.1) < 0 && northAt(350, 0.1) > -10, "350 goes back through 360, not through 180");
});

test("rotate: the turn keys are in the shortcut list", () => {
  assert.ok(SHORTCUTS.some((s) => s.what === "keys.mapTurn" && s.keys.includes("[") && s.keys.includes("]") && s.keys.includes("N")));
});
