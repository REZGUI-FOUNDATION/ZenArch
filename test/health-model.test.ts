import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendOutbox, writeLink } from "../src/core/chat.ts";
import { ANSWER_PREFIX, sendProbe } from "../src/core/chat-ready.ts";
import { saveSettings } from "../src/core/local-model.ts";
import { saveCheck } from "../src/core/claude-headless.ts";
import { CHECKS, checkContext } from "../src/core/repair/checks.ts";

const run = async (home: string) => CHECKS.model(checkContext(home));

test("health part model: sound before a choice, weak when the choice cannot answer, sound when it can (D)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-model-"));
  try {
    assert.equal((await run(home))[0]?.state, "ok", "nothing chosen yet: the first-run screen asks");
    saveSettings(home, { choice: "claude" });
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/w", startedAt: "2026-12-18T10:00:00.000Z" });
    const none = (await run(home))[0];
    assert.deepEqual([none?.state, none?.symptom, none?.evidence["claude"]], ["weak", "model-none", false], "a link alone is not a model that answers");
    const token = sendProbe(home, "s1", Date.now()) as string;
    appendOutbox(home, "s1", undefined, `${ANSWER_PREFIX}${token}`);
    assert.equal((await run(home))[0]?.state, "ok");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("health part model: a local gateway counts only when it lists its models (D)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-model-"));
  const gw = createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ id: "m1" }] }));
  });
  await new Promise<void>((r) => gw.listen(0, "127.0.0.1", r));
  const port = (gw.address() as { port: number }).port;
  try {
    saveSettings(home, { choice: "local", enabled: true, endpoint: `http://127.0.0.1:${port}/v1` });
    assert.equal((await run(home))[0]?.state, "ok");
    await new Promise((r) => gw.close(r));
    const down = (await run(home))[0];
    assert.deepEqual([down?.state, down?.evidence["gateway"]], ["weak", "down"]);
  } finally {
    gw.closeAllConnections?.();
    rmSync(home, { recursive: true, force: true });
  }
});

test("health part model: headless Claude counts once its check answered, and no more after a sign-in fault (D)", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-model-"));
  try {
    saveSettings(home, { choice: "claude" });
    assert.equal((await run(home))[0]?.state, "weak");
    saveCheck(home, { ok: true, at: "2026-12-18T10:00:00.000Z" });
    const ok = (await run(home))[0];
    assert.deepEqual([ok?.state, ok?.evidence["headless"]], ["ok", true]);
    saveCheck(home, { ok: false, at: "2026-12-18T10:05:00.000Z", code: "claude-signin" });
    assert.equal((await run(home))[0]?.state, "weak");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
