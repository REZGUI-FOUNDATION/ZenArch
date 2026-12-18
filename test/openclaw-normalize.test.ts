// Task P5-021: OpenClaw session rows to agent rows, checked on a real recorded answer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { pickSession, pickSessions, sessionRow, toSnapshot } from "../src/adapters/openclaw/normalize.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/openclaw/sessions-2026-12-15.json", import.meta.url), "utf8")) as Record<string, unknown>;

describe("OpenClaw normalizer (P5-021)", () => {
  it("keeps only allow-listed fields of the recorded session", () => {
    const sessions = pickSessions(fixture["sessions.list"]);
    assert.equal(sessions.length, 1);
    assert.deepEqual(sessions[0], { key: "agent:dev:dashboard:24149805-0abf-4631-ad15-c8ac8da00d8c", name: "fixture-a", agentId: "dev", hasActiveRun: false, archived: false, activeRuns: 0, updatedAt: 1797343830319 });
    const snap = toSnapshot({ id: "gw-local", name: "OpenClaw" }, fixture["sessions.list"]);
    assert.equal(snap.agents[0]?.state, "idle");
    assert.equal(snap.agents[0]?.nativeStatus, "idle");
    assert.equal(snap.agents[0]?.lastHeartbeatAt, new Date(1797343830319).toISOString());
    assert.ok(!JSON.stringify(snap).includes("/home/user"), "no path leaks into the snapshot");
  });

  it("maps a live run to working and an archived session to ended", () => {
    const live = sessionRow(pickSession({ key: "k1", label: "a", hasActiveRun: true, activeRunIds: ["r1", "r2"] })!);
    assert.deepEqual([live.state, live.liveRuns, live.nativeStatus], ["working", 2, "active-run"]);
    const unknownSet = sessionRow(pickSession({ key: "k2", hasActiveRun: true })!);
    assert.deepEqual([unknownSet.name, unknownSet.liveRuns], ["k2", 1]);
    const done = sessionRow(pickSession({ key: "k3", archived: true })!);
    assert.deepEqual([done.ended, done.nativeStatus, done.state], [true, "archived", "idle"]);
  });

  it("skips rows without a key and payloads that are not lists", () => {
    assert.deepEqual(pickSessions({ sessions: [{ label: "no key" }, "x", null] }), []);
    assert.deepEqual(pickSessions("nope"), []);
    assert.equal(pickSession({ key: "k", displayName: "x".repeat(500) })?.name.length, 120);
  });
});

describe("secrets in free text", () => {
  it("a secret in a session's display name or label never reaches the snapshot", () => {
    const token = "ghp_" + "B".repeat(36);
    const snap = toSnapshot({ id: "g", name: `gw ${token}` }, { sessions: [{ key: "s1", displayName: `Chat ${token}`, label: `L ${token}` }, { key: "s2", label: `only label ${token}` }] });
    const text = JSON.stringify(snap);
    assert.equal(text.includes(token), false);
    assert.match(text, /REDACTED:github-token/);
  });
});
