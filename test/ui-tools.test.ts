// P6-145: the pure parts of the + button: the rows the page accepts, what it shows, what "Connect all" may press, and its calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { toolsAr, toolsEn } from "../ui/src/lib/i18n-tools.ts";
import { addTool, connectable, connectTool, hideTool, parseTool, searchTools, shown } from "../ui/src/lib/tools.ts";
import type { ToolRow } from "../ui/src/lib/tools.ts";
import { loadCatalog } from "../src/adapters/catalog.ts";

const row = (o: Partial<ToolRow> & { id: string }): ToolRow => ({ name: o.id, role: "agent company", found: "running", via: ["address"], supported: true, connected: false, state: "ready", url: "https://example.org", hidden: false, ...o });
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const answer = (status: number, body: unknown) => { const seen: { path: string; body: unknown }[] = []; globalThis.fetch = (async (p: string, init?: RequestInit) => { seen.push({ path: p, body: JSON.parse(String(init?.body)) }); return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }); }) as typeof fetch; return seen; };

describe("tool rows in the page", () => {
  it("accepts the server's row and drops one that is not", () => {
    const ok = parseTool({ id: "a", name: "A", role: "r", found: "running", via: ["address", 3], supported: true, connected: false, state: "ready", url: "https://x.org", hidden: true, address: "http://127.0.0.1:1", detail: { count: 2, companies: ["x", 5] } });
    assert.deepEqual(ok?.via, ["address"]);
    assert.deepEqual(ok?.detail, { count: 2, companies: ["x"] });
    assert.equal(ok?.hidden, true);
    assert.equal(parseTool({ id: "a" }), undefined);
    assert.equal(parseTool({ id: "a", name: "A", role: "r", found: "maybe", via: [], supported: true, connected: false, state: "ready", url: "u" }), undefined);
    assert.equal(parseTool(null), undefined);
  });
  it("shows what was found, hides what the person hid, and connect-all skips the plan-first tool, unsupported and connected ones", () => {
    const rows = [row({ id: "a" }), row({ id: "b", found: "absent", state: "absent" }), row({ id: "c", hidden: true }), row({ id: "d", supported: false, state: "needs" }), row({ id: "e", connected: true }), row({ id: "claude-code" })];
    assert.deepEqual(shown(rows, false).map((r) => r.id), ["a", "d", "e", "claude-code"]);
    assert.deepEqual(shown(rows, true).map((r) => r.id), ["a", "c", "d", "e", "claude-code"]);
    assert.deepEqual(connectable(rows, "claude-code").map((r) => r.id), ["a"]);
  });
  it("the words exist in both languages, and no catalog product name is written in the page words", () => {
    assert.deepEqual(Object.keys(toolsAr).sort(), Object.keys(toolsEn).sort());
    const words = readFileSync(new URL("../ui/src/lib/i18n-tools.ts", import.meta.url), "utf8");
    for (const c of loadCatalog()) assert.ok(!words.includes(c.name), c.name);
    for (const k of Object.keys(toolsEn)) assert.ok(toolsAr[k as keyof typeof toolsAr] !== "");
  });
});

describe("the calls of the + button", () => {
  it("search, add, connect and hide post to the four routes and read the row", async () => {
    const seen = answer(200, { tools: [row({ id: "a" })], tool: row({ id: "a", connected: true }) });
    const s = await searchTools();
    assert.ok("rows" in s && s.rows.length === 1);
    const a = await addTool({ address: "http://127.0.0.1:3100" });
    assert.ok("row" in a);
    const c = await connectTool("a");
    assert.ok("row" in c && c.row.connected);
    assert.equal(await hideTool("a", true), true);
    assert.deepEqual(seen.map((x) => x.path), ["/api/tools/search", "/api/tools/add", "/api/tools/connect", "/api/tools/hide"]);
    assert.deepEqual(seen[1]!.body, { address: "http://127.0.0.1:3100" });
  });
  it("a refusal keeps its sentence and its code; a dead server is a sentence too", async () => {
    answer(404, { error: "nothing ZenArch knows answered at this address", code: "ZEN-CONN-04" });
    assert.deepEqual(await addTool({ folder: "C:/x" }), { error: "nothing ZenArch knows answered at this address", code: "ZEN-CONN-04" });
    globalThis.fetch = (async () => { throw new Error("down"); }) as typeof fetch;
    const f = await searchTools();
    assert.ok("error" in f && f.error.length > 0);
  });
});
