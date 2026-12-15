import assert from "node:assert/strict";
import { test } from "node:test";
import { alertPaths } from "../ui/src/lib/alert-path.ts";
import type { MapLayout, MapNode } from "../ui/src/lib/map.ts";

const node = (key: string, kind: MapNode["kind"], hub: string, parent?: string): MapNode => ({ key, label: key, kind, hub, x: 0, y: 0, depth: 0, ...(parent ? { parent } : {}) });
const map = (nodes: MapNode[]): MapLayout => ({ hubs: [], nodes, add: { x: 0, y: 0 }, ring: { rx: 1, ry: 1 }, more: 0, box: { x: 0, y: 0, w: 1, h: 1 } });

test("alert path: every link from the centre down to a node that needs you takes its state", () => {
  const m = map([node("f:blog", "needs", "session"), node("s:a", "needs", "session", "f:blog"), node("s:b", "idle", "session", "f:blog"), node("s:c", "working", "session")]);
  assert.deepEqual([...alertPaths(m)].sort(), [["f:blog", "needs"], ["s:a", "needs"], ["session", "needs"]]);
});

test("alert path: stuck colours its own path; where paths share a link, needs you wins", () => {
  const m = map([node("a:boss", "stuck", "agents:x"), node("a:dev", "stuck", "agents:x", "a:boss"), node("a:qa", "needs", "agents:x", "a:boss")]);
  const p = alertPaths(m);
  assert.equal(p.get("a:dev"), "stuck");
  assert.equal(p.get("a:qa"), "needs");
  assert.equal(p.get("a:boss"), "needs", "the shared link to the boss");
  assert.equal(p.get("agents:x"), "needs");
  assert.deepEqual(alertPaths(map([...m.nodes].reverse())), p, "order does not matter");
});

test("alert path: a quiet map has no coloured link, and a loop in the parents ends", () => {
  assert.equal(alertPaths(map([node("s:a", "working", "session"), node("s:b", "idle", "session")])).size, 0);
  assert.equal(alertPaths(map([node("a", "stuck", "t", "b"), node("b", "idle", "t", "a")])).get("t"), "stuck");
});
