import assert from "node:assert/strict";
import { test } from "node:test";
import { layout, ringAngle, shownWith } from "../ui/src/lib/map.ts";
import { flower, GOLDEN } from "../ui/src/lib/sunflower.ts";
import type { Row } from "../ui/src/lib/rows.ts";

const row = (key: string, kind: Row["kind"], group?: string): Row => ({ key, name: key, id: key.slice(2, 6), kind, paused: false, tool: key.startsWith("s:") ? "session" : "agents:paperclip", ...(group ? { group } : {}) });
const rows: Row[] = [
  row("s:aaaa1", "needs", "lab"), row("s:bbbb2", "idle", "lab"), row("a:p:c:cto", "stuck", "Paperclip"),
  row("a:p:c:ceo", "working", "Paperclip"), row("s:cccc3", "working"),
];

test("map: one node per connected tool on the first ring, its rows grouped around it, status from its rows", () => {
  const m = layout(rows);
  assert.deepEqual(m.hubs.map((h) => h.key).sort(), ["agents:paperclip", "session"]);
  assert.deepEqual(m.hubs.map((h) => [h.key, h.kind, h.needs, h.count]).sort(), [["agents:paperclip", "stuck", 0, 2], ["session", "needs", 1, 3]]);
  assert.equal(m.nodes.length, 5);
  assert.equal(m.nodes.find((n) => n.key === "a:p:c:cto")?.hub, "agents:paperclip");
  assert.equal(m.nodes.find((n) => n.key === "s:aaaa1")?.label, "aaaa", "a session under its project shows its short id");
  assert.equal(m.more, 0);
});

test("map: the same rows in any order give the same picture", () => {
  assert.deepEqual(layout([...rows].reverse()), layout(rows));
});

test("map: the cap keeps needs you, stuck and working and folds the quietest idle rows", () => {
  const many = [...rows, ...Array.from({ length: 40 }, (_, i) => row(`s:idle${String(i).padStart(2, "0")}`, "idle", `p${i % 3}`))];
  const m = layout(many, 30);
  assert.equal(m.nodes.filter((n) => !n.folder).length, 30, "folder nodes are not rows");
  assert.equal(m.more, many.length - 30);
  for (const k of ["s:aaaa1", "a:p:c:cto", "a:p:c:ceo", "s:cccc3"]) assert.ok(m.nodes.some((n) => n.key === k), k);
});

test("map: no two nodes or hubs share a spot, and the box holds them all", () => {
  const many = Array.from({ length: 30 }, (_, i) => row(`s:n${String(i).padStart(2, "0")}`, "working", `p${i % 4}`));
  const m = layout(many);
  const spots = [...m.hubs, ...m.nodes].map((p) => `${p.x},${p.y}`);
  assert.equal(new Set(spots).size, spots.length);
  for (const p of [...m.hubs, ...m.nodes, { x: 0, y: 0 }]) {
    assert.ok(p.x > m.box.x && p.x < m.box.x + m.box.w && p.y > m.box.y && p.y < m.box.y + m.box.h);
  }
});

test("map: nothing to show is an empty map around the centre", () => {
  const m = layout([]);
  assert.deepEqual([m.hubs, m.nodes, m.more], [[], [], 0]);
  assert.ok(m.box.w > 0 && m.box.h > 0);
});

// The add slot sits in the middle of the widest gap between hubs: its distance to the nearest hub is half that gap.
const slotInWidestGap = (m: ReturnType<typeof layout>) => {
  const { rx, ry } = m.ring;
  const hubs = m.hubs.map((h) => ringAngle(h.x, h.y, rx, ry)).sort((p, q) => p - q);
  const gaps = hubs.map((a, i) => (hubs[i + 1] ?? (hubs[0] ?? 0) + 2 * Math.PI) - a);
  const at = ringAngle(m.add.x, m.add.y, rx, ry);
  const nearest = Math.min(...hubs.map((a) => Math.abs(Math.atan2(Math.sin(at - a), Math.cos(at - a)))));
  assert.ok(Math.abs(nearest - Math.max(...gaps) / 2) < 0.01, `slot ${at} hubs ${hubs.join(",")}`);
  assert.ok(m.add.x > m.box.x && m.add.x < m.box.x + m.box.w && m.add.y > m.box.y && m.add.y < m.box.y + m.box.h);
};

test("map: with no tool the add slot points straight up from the centre", () => {
  const m = layout([]);
  assert.equal(m.add.x, 0);
  assert.ok(m.add.y < 0);
});

test("map: the add slot takes the widest gap and moves when a tool connects", () => {
  const one = layout([row("s:aaaa1", "idle")]);
  slotInWidestGap(one);
  assert.ok(one.add.x > 0, "one hub on the left: the slot goes to the right");
  const two = layout(rows);
  slotInWidestGap(two);
  const more = layout([...rows, { ...row("s:x", "idle"), key: "x:1", tool: "agents:other" }]);
  slotInWidestGap(more);
  assert.equal(more.hubs.length, 3, "the new tool takes its own place on the ring");
  assert.notDeepEqual(more.add, two.add, "the slot moved to the new widest gap");
  for (const h of more.hubs) assert.notDeepEqual([h.x, h.y], [more.add.x, more.add.y]);
  assert.deepEqual(layout([...rows].reverse()).add, two.add, "same data, same slot");
});

test("map: one node per tool; its containers branch from it with their name, agents hang from them in their reportsTo tree", () => {
  const a = (key: string, container: string, group: string, reportsTo?: string): Row => ({ key, name: key, kind: "idle", paused: false, tool: "agents:paperclip", container, group, ...(reportsTo ? { reportsTo } : {}) });
  const m = layout([a("a:p:x:ceo", "x", "Lab"), { ...a("a:p:x:dev", "x", "Lab", "a:p:x:ceo"), kind: "needs" }, a("a:p:y:lead", "y", "Studio"), a("a:p:y:solo", "y", "Studio", "a:p:x:ceo")]);
  assert.deepEqual(m.hubs.map((h) => [h.key, h.count, h.kids]), [["agents:paperclip", 4, 2]], "one tool node, two containers under it");
  const box = m.nodes.filter((n) => n.holds !== undefined).map((n) => [n.key, n.label, n.kind, n.holds, n.parent]);
  assert.deepEqual(box, [["c:agents:paperclip:x", "Lab", "needs", 2, undefined], ["c:agents:paperclip:y", "Studio", "idle", 2, undefined]]);
  const up = new Map(m.nodes.map((n) => [n.key, n.parent]));
  assert.equal(up.get("a:p:x:ceo"), "c:agents:paperclip:x", "a top agent hangs from its container");
  assert.equal(up.get("a:p:x:dev"), "a:p:x:ceo");
  assert.equal(up.get("a:p:y:solo"), "c:agents:paperclip:y", "never across containers");
});

test("map: a node is shown when its tool and every container above it are open", () => {
  const a = (key: string, reportsTo?: string): Row => ({ key, name: key, kind: "idle", paused: false, tool: "agents:p", container: "x", group: "Lab", ...(reportsTo ? { reportsTo } : {}) });
  const m = layout([a("a:p:x:ceo"), a("a:p:x:dev", "a:p:x:ceo")]);
  const shown = (closed: string[]) => m.nodes.filter(shownWith(m, (k) => !closed.includes(k))).map((n) => n.key).sort();
  assert.deepEqual(shown([]), ["a:p:x:ceo", "a:p:x:dev", "c:agents:p:x"]);
  assert.deepEqual(shown(["c:agents:p:x"]), ["c:agents:p:x"], "a closed container hides its agents");
  assert.deepEqual(shown(["agents:p"]), [], "a closed tool hides everything under it");
});

test("map: sessions in two folders hang from one folder node each; the folder takes its loudest session's state", () => {
  const m = layout([row("s:a1", "idle", "api"), row("s:a2", "needs", "api"), row("s:b1", "working", "blog"), row("s:n1", "idle")]);
  const folders = m.nodes.filter((n) => n.folder);
  assert.deepEqual(folders.map((n) => [n.key, n.label, n.kind, n.parent, n.holds]), [["f:session:api", "api", "needs", undefined, 2], ["f:session:blog", "blog", "working", undefined, 1]]);
  assert.equal(m.nodes.find((n) => n.key === "s:a2")?.parent, "f:session:api");
  assert.equal(m.nodes.find((n) => n.key === "s:b1")?.parent, "f:session:blog");
  assert.equal(m.nodes.find((n) => n.key === "s:n1")?.parent, undefined, "a session with no folder hangs from the tool");
  assert.equal(m.hubs.find((h) => h.key === "session")?.count, 4, "folders are not counted as sessions");
});

test("map: two folders with the same name stay two nodes, keyed by full path; the path is only in the node", () => {
  const at = (key: string, folder: string): Row => ({ ...row(key, "idle", "api"), folder });
  const m = layout([at("s:a1", "/work/api"), at("s:b1", "/home/me/api"), at("s:b2", "/home/me/api")]);
  const folders = m.nodes.filter((n) => n.folder).map((n) => [n.key, n.label, n.path, n.holds]);
  assert.deepEqual(folders.sort(), [["f:session:/home/me/api", "api", "/home/me/api", 2], ["f:session:/work/api", "api", "/work/api", 1]]);
  assert.equal(m.nodes.find((n) => n.key === "s:b2")?.parent, "f:session:/home/me/api");
});

test("map: one folder adds no level", () => {
  const m = layout([row("s:a1", "idle", "api"), row("s:a2", "working", "api"), row("s:n1", "idle")]);
  assert.equal(m.nodes.some((n) => n.folder), false);
  assert.ok(m.nodes.every((n) => n.parent === undefined));
});

test("sunflower: children spiral by the golden angle, never closer than two cells, the first nearest its parent", () => {
  for (let n = 1; n <= 40; n++) {
    const f = flower(n, 34, 40);
    const d = f.spots.map((p) => Math.hypot(p.x, p.y));
    assert.ok((d[0] ?? 0) >= 74 - 1e-9, "the first child clears the parent");
    for (let i = 1; i < n; i++) assert.ok((d[i] ?? 0) > (d[i - 1] ?? 0), "the radius grows with the index");
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const [p, q] = [f.spots[i], f.spots[j]];
      assert.ok(Math.hypot((p?.x ?? 0) - (q?.x ?? 0), (p?.y ?? 0) - (q?.y ?? 0)) >= 68, `n=${n} ${i}-${j}`);
    }
    assert.ok(f.extent >= Math.max(...d) + 34 - 1e-9, "the extent holds every child");
  }
  assert.deepEqual(flower(0, 34, 40), { spots: [], extent: 40 });
  const turned = flower(2, 10, 10, 1).spots[1];
  assert.ok(Math.abs(Math.atan2(turned?.y ?? 0, turned?.x ?? 0) - Math.atan2(Math.sin(1 + GOLDEN), Math.cos(1 + GOLDEN))) < 1e-9);
});

test("map: sessions sit in a sunflower around their folder, folders around the tool; the tool moves out to make room", () => {
  const few = layout([row("s:a1", "idle", "api"), row("s:b1", "idle", "blog")]);
  const many = layout(Array.from({ length: 24 }, (_, i) => row(`s:x${String(i).padStart(2, "0")}`, "idle", `p${i % 3}`)));
  const dist = (m: ReturnType<typeof layout>) => Math.hypot(m.hubs[0]?.x ?? 0, m.hubs[0]?.y ?? 0);
  assert.ok(dist(many) > dist(few), "more children push the tool further from the centre");
  const at = new Map(many.nodes.map((n) => [n.key, n]));
  for (const n of many.nodes) {
    const p = n.parent === undefined ? many.hubs[0] : at.get(n.parent);
    assert.ok(p !== undefined && Math.hypot(n.x - p.x, n.y - p.y) >= 60, `${n.key} clears its parent`);
  }
  const hub = many.hubs[0];
  assert.ok(hub !== undefined && many.nodes.every((n) => Math.hypot(n.x, n.y) > 110), "nothing sits on the centre");
  assert.ok(hub !== undefined && many.nodes.every((n) => Math.hypot(n.x - hub.x, n.y - hub.y) <= hub.reach), "the tool's reach holds its flower");
});

test("map: a closed container keeps no room; its rows wait on its spot", () => {
  const rows8 = Array.from({ length: 12 }, (_, i): Row => ({ key: `a:p:x:${i}`, name: `agent ${i}`, kind: "idle", paused: false, tool: "agents:p", container: "x", group: "Lab" }));
  const opened = layout(rows8);
  const closed = layout(rows8, 30, (k) => k !== "c:agents:p:x");
  assert.ok((closed.hubs[0]?.reach ?? 0) < (opened.hubs[0]?.reach ?? 0));
  const box = closed.nodes.find((n) => n.key === "c:agents:p:x");
  assert.ok(closed.nodes.filter((n) => n.parent === box?.key).every((n) => n.x === box?.x && n.y === box?.y));
});
