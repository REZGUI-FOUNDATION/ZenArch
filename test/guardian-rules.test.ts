// The rules of the guardian (P6-093): waits, the window, frozen against asleep, the lock and its proof, the setting route.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { laterArgs, wantsGuardian } from "../src/cli/guardian.ts";
import { FreezeWatch, LIMITS, nextWait, readGuardianOn } from "../src/core/guardian.ts";
import { guardianAlive, pipePath, stopGuardian, takeGuardianLock } from "../src/core/guardian-lock.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { guardianRoute, saveGuardianOn } from "../src/server/guardian-route.ts";
import { startServer } from "../src/server/http.ts";

const tempHome = (): string => mkdtempSync(path.join(tmpdir(), "zen-guard-"));
const MIN = 60_000;

describe("guardian rules (P6-093)", () => {
  it("waits 1, 2 and 4 s, at most three starts in ten minutes; ten healthy minutes reset the count", () => {
    const starts: number[] = [];
    for (const wait of [1000, 2000, 4000]) {
      assert.equal(nextWait(starts, 100_000), wait);
      starts.push(100_000);
    }
    assert.equal(nextWait(starts, 100_000 + 9 * MIN), undefined);
    assert.equal(nextWait(starts, 100_000 + 10 * MIN), 1000);
  });

  it("30 s without a beat is frozen; a PC that slept is not; a server still loading gets two minutes", () => {
    const w = new FreezeWatch(0);
    for (let t = 5000; t <= 115_000; t += 5000) assert.equal(w.frozen(t), false, `loading at ${t}`);
    w.beat(116_000);
    for (let t = 120_000; t <= 145_000; t += 5000) assert.equal(w.frozen(t), false, `at ${t}`);
    assert.equal(w.frozen(150_000), true);

    const asleep = new FreezeWatch(0);
    asleep.beat(4000);
    assert.equal(asleep.frozen(5000), false);
    const woke = 5000 + 8 * 60 * MIN;
    assert.equal(asleep.frozen(woke), false, "eight hours of sleep are not a freeze");
    for (let t = 5000; t <= 30_000; t += 5000) assert.equal(asleep.frozen(woke + t), false);
    assert.equal(asleep.frozen(woke + 35_000), true, "but a server that stays silent after the wake-up is");
  });

  it("a later start keeps the port and opens no second tab", () => {
    assert.deepEqual(laterArgs(["--open", "--port", "0", "--no-paperclip"], 4711), ["--no-paperclip", "--port", "4711"]);
  });

  it("watches only `serve --guardian`, and not when the flag or the setting says no", () => {
    const home = tempHome();
    assert.equal(wantsGuardian(["serve", "--guardian"], home), true);
    assert.equal(wantsGuardian(["serve"], home), false, "the foreground form stays one process");
    assert.equal(wantsGuardian(["serve", "--guardian", "--no-guardian"], home), false);
    assert.equal(wantsGuardian(["status", "--guardian"], home), false);
    saveGuardianOn(home, { kind: "human" }, false);
    assert.equal(wantsGuardian(["serve", "--guardian"], home), false);
    assert.throws(() => saveGuardianOn(home, { kind: "agent", id: "a" }, true), /only the human/);
  });

  it("a damaged setting keeps the guardian on", () => {
    const home = tempHome();
    mkdirSync(path.join(home, "control"));
    writeFileSync(path.join(home, "control", "guardian.json"), "{");
    assert.equal(readGuardianOn(home), true);
    assert.throws(() => saveGuardianOn(home, { kind: "human" }, false), /damaged/);
    assert.equal(existsSync(path.join(home, "audit")), false, "nothing changed, so nothing is audited");
  });
});

describe("guardian lock (P6-093)", () => {
  it("one guardian per data home; only a caller that knows the token stops it", async () => {
    const home = tempHome();
    const other = tempHome();
    let stops = 0;
    const options = { key: () => "the-token", child: () => undefined, stop: () => void (stops++, void lock?.release()) };
    const lock = await takeGuardianLock(home, options);
    assert.ok(lock);
    assert.equal(await takeGuardianLock(home, options), undefined, "never two for one home");
    const second = await takeGuardianLock(other, options);
    assert.ok(second, "another data home has its own");
    await second.release();
    assert.equal(await guardianAlive(home), true);
    const refused = await stopGuardian(home, "wrong", 1000);
    assert.deepEqual(refused, { pid: process.pid, child: undefined });
    assert.equal(stops, 0);
    assert.equal(await stopGuardian(home, "the-token", 3000), "stopped");
    assert.equal(stops, 1);
    assert.equal(await guardianAlive(home), false);
    assert.equal(await stopGuardian(home, "the-token"), "none");
  });

  it("a socket file left by a killed guardian is replaced", { skip: process.platform === "win32" ? "named pipes leave no file" : false }, async () => {
    const home = tempHome();
    writeFileSync(pipePath(home), "");
    const lock = await takeGuardianLock(home, { key: () => undefined, child: () => undefined, stop: () => undefined });
    assert.ok(lock);
    await lock.release();
  });
});

describe("guardian setting route (P6-093)", () => {
  it("reads, and changes only with a same-origin confirm; the change is audited", async () => {
    const home = tempHome();
    const token = "t".repeat(40);
    const s = await startServer({ home, port: 0, token, routes: [guardianRoute(home, { restartedAfter: "crashed" })] });
    try {
      const url = `http://127.0.0.1:${s.port}/api/guardian`;
      const get = await fetch(url, { headers: { "x-zenarch-token": token } });
      const view = (await get.json()) as { on: boolean; guarded: boolean; last: { cause: string } };
      assert.deepEqual([view.on, view.guarded, view.last.cause], [true, true, "crashed"]);
      const post = (body: unknown, origin = `http://127.0.0.1:${s.port}`) => fetch(url, { method: "POST", headers: { "x-zenarch-token": token, "content-type": "application/json", origin }, body: JSON.stringify(body) });
      assert.ok(WRITE_PATHS.includes("/api/guardian"));
      assert.equal((await post({ on: false })).status, 400, "no confirm");
      assert.equal((await post({ on: false, confirm: true }, "http://evil.example")).status, 403);
      assert.equal(readGuardianOn(home), true);
      assert.equal((await post({ on: false, confirm: true })).status, 200);
      assert.equal(readGuardianOn(home), false);
      const day = new Date().toISOString().slice(0, 10);
      assert.equal(LIMITS.waitsMs.length, 3);
      assert.match(readFileSync(path.join(home, "audit", `${day}.jsonl`), "utf8"), /guardian\.setting.*"to":false/);
    } finally {
      await s.close();
    }
  });
});
