import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { serve } from "../src/server/serve.ts";

test("serve wires the adapters and the server, and stops cleanly", async () => {
  const base = mkdtempSync(path.join(tmpdir(), "zen-serve-"));
  const projectsDir = path.join(base, "projects");
  mkdirSync(projectsDir);
  const running = await serve({ home: path.join(base, "home"), port: 0, paperclip: false, projectsDir, uiDir: path.join(base, "none") });
  try {
    const res = await fetch(`http://127.0.0.1:${running.server.port}/api/sitrep`, { headers: { "x-zenarch-token": running.server.token } });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(((await res.json()) as { sessions: unknown }).sessions));
  } finally {
    await running.stop();
  }
});
