// Milestone M6-C, task P6-046: one item from each channel lands once in the inbox. A pending decision (written
// by the real decision hook's record builder), a human step (a task), a webhook call (the real /connect/hook
// route) and a capture (the real capture route) each give one item; a paired chat's message gives one when its
// journal record is there. NOTE: no code writes that `channel.message` journal record yet (the Telegram plugin,
// P6-023, is not built), so the test appends the record the design describes by hand; see the pull request.
// Then: a second read gives the same list, a repeated call is a second item, and a read item is not counted twice.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { addConnection } from "../src/core/connections.ts";
import { Journal } from "../src/core/journal.ts";
import { createTask, openStep } from "../src/core/tasks.ts";
import { capturesRoute } from "../src/server/captures-route.ts";
import { connectRoute } from "../src/server/connect-route.ts";
import { startServer } from "../src/server/http.ts";
import { inboxRoute, inboxView } from "../src/server/inbox-route.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const D = "11111111-1111-4111-8111-111111111111";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, headers: Record<string, string>, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = "";
      res.on("data", (c: Buffer) => (text += c.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(body);
  });
}
const local = (port: number) => ({ "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });

describe("one item from each channel lands once in the inbox (M6-C, P6-046)", () => {
  it("decision, step, webhook, capture and chat message: one item each, the same on a second read", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-inbox-channels-"));
    dirs.push(home);
    const human = { kind: "human" } as const;
    // A pending decision, as the hook writes it.
    mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
    const hookText = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", cwd: "/w/site", tool_name: "Bash", tool_input: { command: "npm i" } });
    writeFileSync(path.join(home, "decisions", "pending", `${D}.json`), JSON.stringify(pendingRequest(hookText, D, new Date(), 600_000)));
    // A human step.
    const task = createTask(home, human, { title: "Release" });
    openStep(home, human, task.id, "sign the tag");
    // A paired chat's message (the record the design describes; no producer exists yet).
    new Journal(home).append("channel.message", { channel: "telegram", name: "my chat", label: { level: "S2" }, text: "hello" }, { source: "channel:telegram" });
    const hook = addConnection(home, human, { name: "builds", kind: "webhook" });
    const s = await startServer({ home, port: 0, token: "tok", routes: [capturesRoute(home), inboxRoute(home)], connect: connectRoute(home) });
    try {
      assert.equal((await call(s.port, "POST", "/connect/hook", { "content-type": "application/json", "x-zenarch-connection": hook.token }, JSON.stringify({ build: "green" }))).status, 200);
      assert.equal((await call(s.port, "POST", "/api/captures", { ...local(s.port), "content-type": "application/json" }, JSON.stringify({ url: "https://example.com/a" }))).status, 201);

      const read = async () => ((await call(s.port, "GET", "/api/inbox", { "x-zenarch-token": "tok" })).body["items"] as { id: string; kind: string; channel: string; todo: boolean; read: boolean }[]);
      const first = await read();
      assert.deepEqual(first.map((i) => i.kind).sort(), ["capture", "decision", "message", "step", "webhook"], "one item per source");
      assert.equal(new Set(first.map((i) => i.id)).size, first.length, "no id twice");
      assert.deepEqual(Object.fromEntries(first.map((i) => [i.kind, i.channel])), { decision: "decisions", step: "steps", message: "channel:telegram", webhook: `hook:${hook.connection.id}`, capture: "capture:pc" });
      assert.deepEqual(first.filter((i) => i.todo).map((i) => i.kind).sort(), ["decision", "step"], "decisions and steps are to do");
      assert.deepEqual(await read(), first, "a second read gives the same list");

      // Each channel filter returns exactly its one item.
      for (const i of first) {
        const only = (await call(s.port, "GET", `/api/inbox?channel=${encodeURIComponent(i.channel)}`, { "x-zenarch-token": "tok" })).body["items"] as { id: string }[];
        assert.deepEqual(only.map((x) => x.id), [i.id]);
      }

      // A second webhook call is a second item (one per call), and reading one does not make it count twice.
      await call(s.port, "POST", "/connect/hook", { "content-type": "application/json", "x-zenarch-connection": hook.token }, "{}");
      const hooks = (await read()).filter((i) => i.kind === "webhook");
      assert.equal(hooks.length, 2);
      const mark = await call(s.port, "POST", "/api/inbox/read", { ...local(s.port), "content-type": "application/json" }, JSON.stringify({ id: hooks[0]!.id, read: true }));
      assert.equal(mark.status, 200);
      const after2 = await read();
      assert.equal(after2.length, first.length + 1, "marking read adds nothing and removes nothing");
      assert.equal(after2.find((i) => i.id === hooks[0]!.id)?.read, true);
      assert.equal(inboxView(home, new Date()).items.length, after2.length, "the view and the route agree");
    } finally {
      await s.close();
    }
  });
});
