// `zenarch doctor`'s port check (board 18/12/2026): a port held by ZenArch itself is ok, not a warning. Never the live port:
// every server here is on a free port of its own, with a temporary home.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { answersAsZenarch, portCheck } from "../src/cli/doctor.ts";
import { startServer } from "../src/server/http.ts";

test("a port held by ZenArch says ZenArch is running there", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-doctor-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [] });
  try {
    assert.equal(await answersAsZenarch(s.port), true);
    assert.deepEqual(await portCheck(s.port), { ok: true, name: "Port", detail: `ZenArch is running on ${s.port}` });
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a port held by another program is a warning; a free port is ok", async () => {
  const other = createServer((_req, res) => res.writeHead(401, { "content-type": "text/plain" }).end("go away\n"));
  await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
  const port = (other.address() as AddressInfo).port;
  try {
    assert.equal(await answersAsZenarch(port), false);
    const c = await portCheck(port);
    assert.equal(c.ok, false);
    assert.match(c.detail, /in use by another program/);
  } finally {
    await new Promise((r) => other.close(r));
  }
  assert.deepEqual(await portCheck(port, async () => true), { ok: true, name: "Port", detail: `127.0.0.1:${port} is free` });
});
