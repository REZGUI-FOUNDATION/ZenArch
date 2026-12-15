import assert from "node:assert/strict";
import { test } from "node:test";
import { layout, leadOf, ringAngle } from "../ui/src/lib/map.ts";
import { hubOf } from "../ui/src/lib/rows.ts";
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
  assert.ok(one.add.y > 0, "one hub at the top: the slot goes to the bottom");
  const two = layout(rows);
  slotInWidestGap(two);
  const more = layout([...rows, { ...row("s:x", "idle"), key: "x:1", tool: "agents:other" }]);
  slotInWidestGap(more);
  assert.equal(more.hubs.length, 3, "the new tool takes its own place on the ring");
  assert.notDeepEqual(more.add, two.add, "the slot moved to the new widest gap");
  for (const h of more.hubs) assert.notDeepEqual([h.x, h.y], [more.add.x, more.add.y]);
  assert.deepEqual(layout([...rows].reverse()).add, two.add, "same data, same slot");
});

test("map: two containers of one tool get two hubs; the container name and its top agent are on the hub", () => {
  const a = (key: string, container: string, group: string, reportsTo?: string): Row => ({ key, name: key, kind: "idle", paused: false, tool: "agents:paperclip", container, group, ...(reportsTo ? { reportsTo } : {}) });
  const m = layout([a("a:p:x:ceo", "x", "Lab"), a("a:p:x:dev", "x", "Lab", "a:p:x:ceo"), a("a:p:y:lead", "y", "Studio"), a("a:p:y:solo", "y", "Studio")]);
  assert.deepEqual(m.hubs.map((h) => [h.key, h.label, h.container, h.lead, h.count]).sort(), [
    ["agents:paperclip/x", "agents:paperclip", "Lab", "a:p:x:ceo", 2],
    ["agents:paperclip/y", "agents:paperclip", "Studio", "a:p:y:lead", 2],
  ]);
  assert.equal(hubOf({ tool: "session" }), "session");
});

test("map: the lead is the top agent with the largest tree, ties by key", () => {
  assert.equal(leadOf([]), undefined);
  assert.equal(leadOf([{ key: "b" }, { key: "a" }]), "a");
  assert.equal(leadOf([{ key: "a" }, { key: "b" }, { key: "c", reportsTo: "b" }]), "b");
});

test("map: sessions in two folders hang from one folder node each; the folder takes its loudest session's state", () => {
  const m = layout([row("s:a1", "idle", "api"), row("s:a2", "needs", "api"), row("s:b1", "working", "blog"), row("s:n1", "idle")]);
  const folders = m.nodes.filter((n) => n.folder);
  assert.deepEqual(folders.map((n) => [n.key, n.label, n.kind, n.parent]), [["f:session:api", "api", "needs", undefined], ["f:session:blog", "blog", "working", undefined]]);
  assert.equal(m.nodes.find((n) => n.key === "s:a2")?.parent, "f:session:api");
  assert.equal(m.nodes.find((n) => n.key === "s:b1")?.parent, "f:session:blog");
  assert.equal(m.nodes.find((n) => n.key === "s:n1")?.parent, undefined, "a session with no folder hangs from the tool");
  assert.equal(m.hubs.find((h) => h.key === "session")?.count, 4, "folders are not counted as sessions");
});

test("map: one folder adds no level", () => {
  const m = layout([row("s:a1", "idle", "api"), row("s:a2", "working", "api"), row("s:n1", "idle")]);
  assert.equal(m.nodes.some((n) => n.folder), false);
  assert.ok(m.nodes.every((n) => n.parent === undefined));
});
