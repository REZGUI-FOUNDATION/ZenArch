import assert from "node:assert/strict";
import { test } from "node:test";
import { directLinks } from "../ui/src/lib/direct.ts";
import { layout } from "../ui/src/lib/map.ts";
import { isOpen, OPEN_MAX, parents, treeSpots } from "../ui/src/lib/tree.ts";
import type { Row } from "../ui/src/lib/rows.ts";

const agent = (id: string, reportsTo?: string): Row => ({ key: `a:p:c:${id}`, name: id, kind: "working", paused: false, tool: "agents:p", container: "c", ...(reportsTo ? { reportsTo: `a:p:c:${reportsTo}` } : {}) });
// The demo company: the boss on top; builder, writer, designer under it; tester under builder.
const demo = [agent("boss"), agent("builder", "boss"), agent("writer", "boss"), agent("designer", "boss"), agent("tester", "builder")];

test("tree: each agent hangs under the one it reports to; a missing parent or a loop makes a top agent", () => {
  const up = parents([...demo, agent("orphan", "gone"), agent("x", "y"), agent("y", "x"), agent("self", "self")]);
  assert.equal(up.get("a:p:c:tester"), "a:p:c:builder");
  assert.equal(up.get("a:p:c:builder"), "a:p:c:boss");
  assert.equal(up.get("a:p:c:boss"), undefined);
  assert.equal(up.get("a:p:c:orphan"), undefined, "a parent that ended is not on the map");
  assert.equal(up.get("a:p:c:self"), undefined);
  assert.deepEqual([up.get("a:p:c:x"), up.get("a:p:c:y")], [undefined, "a:p:c:x"], "a loop is cut at its smallest key");
});

test("tree: depth grows away from the hub, a parent sits over its children, siblings never share a spot", () => {
  const s = new Map(treeSpots(demo, 60, 80, 90).map((x) => [x.key, x]));
  assert.deepEqual([...s.values()].map((x) => [x.key.slice(6), x.depth, x.along]).sort(), [["boss", 0, 90], ["builder", 1, 170], ["designer", 1, 170], ["tester", 2, 250], ["writer", 1, 170]]);
  const kids = ["builder", "designer", "writer"].map((k) => s.get(`a:p:c:${k}`)?.across ?? NaN);
  assert.equal(new Set(kids).size, 3);
  assert.equal(s.get("a:p:c:boss")?.across, (Math.min(...kids) + Math.max(...kids)) / 2);
  assert.equal(s.get("a:p:c:tester")?.across, s.get("a:p:c:builder")?.across);
});

test("tree: a hub opens by default with OPEN_MAX children or fewer; the user's choice wins", () => {
  assert.equal(isOpen("h", OPEN_MAX, new Map()), true);
  assert.equal(isOpen("h", OPEN_MAX + 1, new Map()), false);
  assert.equal(isOpen("h", 2, new Map([["h", false]])), false);
  assert.equal(isOpen("h", 20, new Map([["h", true]])), true);
});

test("map: a company hub is a tree with parent links; session hubs keep their cluster", () => {
  const m = layout([...demo, { key: "s:abc", name: "lab", id: "abc", kind: "idle", paused: false, tool: "session" }]);
  assert.deepEqual(m.hubs.map((h) => [h.key, h.tree]).sort(), [["agents:p", true], ["session", false]]);
  assert.equal(m.nodes.find((n) => n.key === "a:p:c:tester")?.parent, "a:p:c:builder");
  assert.equal(m.nodes.find((n) => n.key === "a:p:c:boss")?.parent, "c:agents:p:c", "a top agent hangs from its container");
  assert.equal(m.nodes.find((n) => n.key === "s:abc")?.parent, undefined);
  const spots = m.nodes.map((n) => `${n.x},${n.y}`);
  assert.equal(new Set(spots).size, spots.length);
});

test("direct links: only a live direct contact draws a link; a hidden node gives its end to the nearest drawn node above it", () => {
  const m = layout(demo);
  const now = 1_000_000;
  const direct = new Map([["a:p:c:tester", now - 5_000], ["a:p:c:writer", now - 120_000]]);
  const open = directLinks(m, direct, now, () => true);
  const tester = m.nodes.find((n) => n.key === "a:p:c:tester");
  assert.deepEqual(open, [{ key: "a:p:c:tester", label: "tester", x: tester?.x, y: tester?.y }]);
  const hub = m.hubs[0];
  assert.deepEqual(directLinks(m, direct, now, () => false).map((d) => [d.x, d.y]), [[hub?.x, hub?.y]]);
  const box = m.nodes.find((n) => n.key === "c:agents:p:c");
  assert.deepEqual(directLinks(m, direct, now, (n) => n.holds !== undefined).map((d) => [d.x, d.y]), [[box?.x, box?.y]], "a closed container takes it");
  assert.deepEqual(directLinks(m, new Map(), now, () => true), [], "no signal, no link: never faked");
});
