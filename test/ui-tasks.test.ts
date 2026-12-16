import assert from "node:assert/strict";
import { test } from "node:test";
import { COLUMNS, columnsOf, fetchTasks, folderName, moveTask, parseTasks } from "../ui/src/lib/tasks.ts";

const card = (id: string, status: string, updated: string) => ({ id, title: `T ${id}`, status, updated, goal: "g", archived: false });

test("six columns in the board's order; cancelled is hidden; newest change first", () => {
  assert.deepEqual([...COLUMNS], ["inbox", "ready", "doing", "waiting", "review", "done"]);
  const tasks = parseTasks({ tasks: [card("a", "inbox", "2026-12-15T10:00:00Z"), card("b", "inbox", "2026-12-15T11:00:00Z"), card("c", "cancelled", "2026-12-15T12:00:00Z"), card("d", "done", "2026-12-15T09:00:00Z")] });
  const cols = columnsOf(tasks);
  assert.deepEqual(cols.inbox.map((t) => t.id), ["b", "a"]);
  assert.deepEqual(cols.done.map((t) => t.id), ["d"]);
  assert.equal(Object.values(cols).flat().some((t) => t.id === "c"), false);
});

test("broken rows from the server are dropped, not shown", () => {
  assert.deepEqual(parseTasks(null), []);
  assert.deepEqual(parseTasks({ tasks: "x" }), []);
  const kept = parseTasks({ tasks: [card("ok", "ready", "x"), { id: 1, title: "t", status: "ready", updated: "x" }, card("bad", "lost", "x"), null] });
  assert.deepEqual(kept.map((t) => t.id), ["ok"]);
});

test("a project shows as its folder name, on any system", () => {
  assert.equal(folderName("/home/u/work/blog"), "blog");
  assert.equal(folderName("C:\\Users\\u\\site\\"), "site");
});

test("fetch and move talk to /api/tasks and keep the server's reason", async () => {
  let seen = "";
  const ok = (async (url: string | URL | Request, init?: RequestInit) => { seen = `${String(url)} ${init?.body ?? ""}`; return new Response(JSON.stringify({ tasks: [card("a", "doing", "x")] })); }) as typeof fetch;
  assert.equal((await fetchTasks(ok))?.[0]?.id, "a");
  assert.deepEqual(await moveTask("a", "review", ok), { ok: true });
  assert.equal(seen, '/api/tasks/move {"id":"a","status":"review"}');
  const bad = (async () => new Response(JSON.stringify({ error: "no task a" }), { status: 404 })) as typeof fetch;
  assert.deepEqual(await moveTask("a", "done", bad), { ok: false, why: "no task a" });
  const down = (async () => { throw new Error("x"); }) as typeof fetch;
  assert.deepEqual(await moveTask("a", "done", down), { ok: false });
  assert.equal(await fetchTasks(down), undefined);
});

test("adding a task posts a trimmed title and an optional goal; the server's reason is kept", async () => {
  const seen: string[] = [];
  const ok = (async (url: string | URL | Request, init?: RequestInit) => { seen.push(`${String(url)} ${init?.method} ${init?.body}`); return new Response("{}"); }) as typeof fetch;
  const { addTask } = await import("../ui/src/lib/tasks.ts");
  assert.deepEqual(await addTask("  Write docs ", "", ok), { ok: true });
  assert.deepEqual(await addTask("Fix", "two pages", ok), { ok: true });
  assert.deepEqual(seen, ['/api/tasks POST {"title":"Write docs"}', '/api/tasks POST {"title":"Fix","goal":"two pages"}']);
  const bad = (async () => new Response(JSON.stringify({ error: "the title is 1 to 200 characters on one line" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await addTask("x", "", bad), { ok: false, why: "the title is 1 to 200 characters on one line" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.deepEqual(await addTask("x", "", down), { ok: false, why: "offline" });
});
