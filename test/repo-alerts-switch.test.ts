// Task P5-075: the Telegram alerts switch of the agents repos and the chat id kept only while it is on.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import type { RepoView } from "../src/adapters/agents-repo/read.ts";
import { readAutonomy, saveAutonomy } from "../src/core/autonomy-store.ts";
import { channelSendEvent } from "../src/core/channel.ts";
import { pairChat, revokeChat } from "../src/core/chats.ts";
import { EventBus } from "../src/core/events.ts";
import { PairingCodes } from "../src/core/phones.ts";
import { ALERT_CHATS_FILE, readAlertChats } from "../src/core/repo-alert-chats.ts";
import { alertsStatus, setAlerts } from "../src/core/repo-alerts-switch.ts";
import { RepoAlerts } from "../src/core/repo-alerts.ts";
import { agentsRepoRoute } from "../src/server/agents-repo-route.ts";
import { startServer } from "../src/server/http.ts";

const START = new Date(Date.now() - 60_000);
const CHAT = "987654321";
const human = { kind: "human" as const, id: "board" };
const view: RepoView = { repo: "o/r", state: "ok", agents: [], domains: [], missions: [], needsBoard: [{ number: 1, title: "Decide", url: "https://github.com/o/r/issues/1", createdAt: "2099-01-01T00:00:00Z", author: "b" }], fetchLocal: [], ready: [], proposals: [], notes: [] };
const settle = () => new Promise((r) => setTimeout(r, 50));
const setup = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-alerts-sw-"));
  const codes = new PairingCodes("chat");
  const { code } = codes.create(home, { kind: "human" }, START);
  const chat = pairChat(home, codes, { channel: "telegram", chat: CHAT, text: code }, START)!;
  const bus = new EventBus();
  const sent: { chat: string; text: string }[] = [];
  bus.on(channelSendEvent("telegram"), (m) => void sent.push(m));
  return { home, bus, chat, sent };
};
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const auditText = (home: string): string => files(path.join(home, "audit")).map((f) => readFileSync(f, "utf8")).join("\n");

describe("the alerts switch (P5-075)", () => {
  it("on writes the allow rule and audits; off removes it and audits; other rules stay", () => {
    const { home } = setup();
    saveAutonomy(home, human, [{ kind: "send-message", agent: "other", decision: "ask" }], START);
    assert.equal(setAlerts(home, human, true, START).on, true);
    assert.deepEqual(readAutonomy(home).map((r) => [r.agent, r.kind, r.decision]), [["other", "send-message", "ask"], ["agents-repo", "send-message", "allow"]]);
    assert.equal(setAlerts(home, human, false, START).on, false);
    assert.deepEqual(readAutonomy(home).map((r) => r.agent), ["other"]);
    assert.equal((auditText(home).match(/autonomy\.change/g) ?? []).length, 3);
  });
  it("only the human turns it on", () => {
    const { home } = setup();
    assert.throws(() => setAlerts(home, { kind: "agent", id: "x" }, true), /only be changed by the human/);
    assert.equal(readAutonomy(home).length, 0);
    assert.match(auditText(home), /autonomy\.refused/);
  });
  it("the state: off, no chat, waiting for a message, ready", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-alerts-sw-"));
    assert.equal(alertsStatus(home).state, "off");
    setAlerts(home, human, true, START);
    assert.equal(alertsStatus(home).state, "no-chat");
    const s = setup();
    setAlerts(s.home, human, true, START);
    assert.deepEqual([alertsStatus(s.home).state, alertsStatus(s.home).paired], ["waiting", 1]);
    new RepoAlerts(s.home, s.bus, START).remember(s.chat, CHAT);
    assert.deepEqual([alertsStatus(s.home).state, alertsStatus(s.home).ready], ["ready", 1]);
  });
});

describe("the kept chat id (P5-075)", () => {
  it("is written only while the switch is on, owner-only on POSIX, and never in the audit or any other file", () => {
    const { home, bus, chat } = setup();
    const a = new RepoAlerts(home, bus, START);
    a.remember(chat, CHAT);
    assert.equal(existsSync(path.join(home, ALERT_CHATS_FILE)), false);
    setAlerts(home, human, true, START);
    a.remember(chat, CHAT);
    const file = path.join(home, ALERT_CHATS_FILE);
    assert.deepEqual(readAlertChats(home), { [chat.id]: CHAT });
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
    for (const f of files(home).filter((x) => x !== file)) assert.equal(readFileSync(f, "utf8").includes(CHAT), false, f);
  });
  it("is deleted when the switch goes off", () => {
    const { home, bus, chat } = setup();
    setAlerts(home, human, true, START);
    new RepoAlerts(home, bus, START).remember(chat, CHAT);
    setAlerts(home, human, false, START);
    assert.equal(existsSync(path.join(home, ALERT_CHATS_FILE)), false);
  });
  it("is deleted when the chat is revoked", () => {
    const { home, bus, chat } = setup();
    setAlerts(home, human, true, START);
    new RepoAlerts(home, bus, START).remember(chat, CHAT);
    revokeChat(home, human, chat.id, START);
    assert.equal(existsSync(path.join(home, ALERT_CHATS_FILE)), false);
    assert.equal(alertsStatus(home).state, "no-chat");
  });
  it("alerts after a restart go out without a new message; with the switch off nothing is sent", async () => {
    const { home, bus, chat, sent } = setup();
    setAlerts(home, human, true, START);
    new RepoAlerts(home, bus, START).remember(chat, CHAT);
    const restarted = new RepoAlerts(home, bus, START);
    restarted.onRead([view]);
    await settle();
    assert.deepEqual(sent.map((m) => m.chat), [CHAT]);
    setAlerts(home, human, false);
    new RepoAlerts(home, bus, START).onRead([view]);
    await settle();
    assert.equal(sent.length, 1);
  });
});

test_route();
function test_route(): void {
  it("the route: GET shows the state without any chat id; POST turns it on and off; a bare value is refused", async () => {
    const { home, chat, bus } = setup();
    const plugin = { view: () => [], refresh: async () => [] } as never;
    const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRepoRoute(plugin, { home })] });
    const call = (method: string, url: string, body?: unknown): Promise<{ status: number; text: string }> => new Promise((resolve, reject) => {
      const headers = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" };
      const req = request({ host: "127.0.0.1", port: s.port, path: url, method, headers }, (res) => { let out = ""; res.on("data", (c) => (out += c)); res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out })); });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
    try {
      assert.equal((await call("POST", "/api/agents-repo/alerts", { on: "yes" })).status, 400);
      const on = await call("POST", "/api/agents-repo/alerts", { on: true });
      assert.deepEqual(JSON.parse(on.text), { alerts: { on: true, state: "waiting", paired: 1, ready: 0 } });
      new RepoAlerts(home, bus, START).remember(chat, CHAT);
      const got = await call("GET", "/api/agents-repo");
      assert.equal(got.text.includes(CHAT), false);
      assert.equal(JSON.parse(got.text).alerts.state, "ready");
      assert.equal(JSON.parse((await call("POST", "/api/agents-repo/alerts", { on: false })).text).alerts.state, "off");
    } finally {
      await s.close();
    }
  });
}
