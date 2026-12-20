import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { capturesRoute } from "../src/server/captures-route.ts";
import { chatRoute } from "../src/server/chat-route.ts";
import { startServer } from "../src/server/http.ts";

function post(port: number, p: string, body: string): Promise<number> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode ?? 0)); });
    req.on("error", reject);
    req.end(body);
  });
}

test("a JSON body that is not an object gives 400, not 500 (#794, #795)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-null-body-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [chatRoute(home), capturesRoute(home)] });
  try {
    for (const body of ["null", "42", '"x"', "[]", "true"]) {
      assert.equal(await post(s.port, "/api/chat/recheck", body), 400, `recheck ${body}`);
      assert.equal(await post(s.port, "/api/captures", body), 400, `captures ${body}`);
    }
    assert.equal(await post(s.port, "/api/chat/recheck", JSON.stringify({ session: "nobody" })), 409, "an object still reaches the route");
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
