// Task P5-050: the install wizard's routes. A step that changes the PC waits for the board's answer on
// screen; check and test steps run on their own; every write needs the board's page and confirm: true.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { startServer } from "../src/server/http.ts";
import { recipesRoute } from "../src/server/recipes-route.ts";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out.startsWith("{") ? (JSON.parse(out) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const until = async (f: () => Promise<boolean>) => { for (let i = 0; i < 200 && !(await f()); i++) await new Promise((r) => setTimeout(r, 10)); };

describe("install wizard routes (P5-050)", () => {
  it("lists the bundled recipe, waits for the human on the configure step, then reports ready", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-recipes-"));
    const ran: string[] = [];
    const s = await startServer({ home, port: 0, token: "tok", routes: [recipesRoute(home, async (cmd, args) => (ran.push([cmd, ...args].join(" ")), { code: 0, output: "" }))] });
    try {
      const list = await call(s.port, "GET", "/api/recipes");
      const recipes = list.body["recipes"] as { id: string; steps: { cmd: string; args: string[] }[] }[];
      assert.deepEqual(recipes.map((r) => r.id), ["claude-code"]);
      assert.deepEqual(recipes[0]!.steps.map((x) => [x.cmd, ...x.args].join(" ")), ["zenarch --version", "zenarch setup --yes", "zenarch setup --check"]);
      assert.equal((await call(s.port, "POST", "/api/recipes/run", { id: "claude-code" })).status, 400, "confirm first");
      assert.equal((await call(s.port, "POST", "/api/recipes/run", { id: "nope", confirm: true })).status, 404);
      assert.equal((await call(s.port, "POST", "/api/recipes/run", { id: "claude-code", confirm: true })).status, 200);
      const run = async () => (await call(s.port, "GET", "/api/recipes")).body["run"] as { waiting?: { id: string }; result?: { ready: boolean } };
      await until(async () => (await run()).waiting !== undefined);
      assert.equal((await run()).waiting?.id, "sensors");
      assert.deepEqual(ran, ["zenarch --version"], "nothing that changes the PC ran before the answer");
      assert.equal((await call(s.port, "POST", "/api/recipes/run", { id: "claude-code", confirm: true })).status, 409, "one run at a time");
      assert.equal((await call(s.port, "POST", "/api/recipes/step", { step: "other", yes: true, confirm: true })).status, 409);
      assert.equal((await call(s.port, "POST", "/api/recipes/step", { step: "sensors", yes: true, confirm: true })).status, 200);
      await until(async () => (await run()).result !== undefined);
      assert.equal((await run()).result?.ready, true);
      assert.deepEqual(ran, ["zenarch --version", "zenarch setup --yes", "zenarch setup --check"]);
    } finally {
      await s.close();
    }
  });
});
