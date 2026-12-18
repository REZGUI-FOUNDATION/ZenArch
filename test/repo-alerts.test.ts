// Task P5-061: Telegram alerts for new needs-board Issues and fetch-local requests (docs/design/P5-062-one-cockpit.md, point 7).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import type { BoardIssue, RepoView } from "../src/adapters/agents-repo/read.ts";
import { channelSendEvent } from "../src/core/channel.ts";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { pairChat } from "../src/core/chats.ts";
import { EventBus } from "../src/core/events.ts";
import { PairingCodes } from "../src/core/phones.ts";
import { newAlerts, NO_ALERTS, RepoAlerts } from "../src/core/repo-alerts.ts";

const START = new Date("2026-12-18T12:00:00Z");
const issue = (n: number, createdAt: string, title = `Issue ${n}`): BoardIssue => ({ number: n, title, url: `https://github.com/o/r/issues/${n}`, createdAt, author: "bob" });
const view = (needsBoard: BoardIssue[], fetchLocal: BoardIssue[] = [], repo = "o/r"): RepoView => ({ repo, state: "ok", agents: [], domains: [], missions: [], needsBoard, fetchLocal, ready: [], proposals: [], notes: [] });
const OLD = "2026-12-18T10:00:00Z", NEW = "2026-12-18T12:30:00Z";

describe("newAlerts (P5-061)", () => {
  it("the first read of a repo counts only Issues created after the start", () => {
    const r = newAlerts(NO_ALERTS, [view([issue(1, OLD), issue(2, NEW)])], START);
    assert.deepEqual(r.alerts.map((a) => a.key), ["o/r#2"]);
    assert.equal(r.alerts[0]?.text, "ZenArch: needs-board in o/r: Issue 2 https://github.com/o/r/issues/2");
  });
  it("a later read sends each new item once, old or not, and never again", () => {
    const first = newAlerts(NO_ALERTS, [view([issue(1, OLD)])], START);
    assert.equal(first.alerts.length, 0);
    const next = newAlerts(first.state, [view([issue(1, OLD), issue(3, OLD)])], START);
    assert.deepEqual(next.alerts.map((a) => a.key), ["o/r#3"]);
    assert.equal(newAlerts(next.state, [view([issue(1, OLD), issue(3, OLD)])], START).alerts.length, 0);
  });
  it("fetch-local requests have their own wording; a repo seen for the first time later uses the start rule", () => {
    const s = newAlerts(NO_ALERTS, [view([])], START).state;
    const r = newAlerts(s, [view([], [issue(4, NEW)]), view([issue(5, OLD)], [], "o/two")], START);
    assert.deepEqual(r.alerts.map((a) => a.text), ["ZenArch: fetch-local request in o/r: Issue 4 https://github.com/o/r/issues/4"]);
  });
  it("a failed first read marks nothing, so the next good read still keeps the start rule", () => {
    const lost: RepoView = { ...view([]), state: "lost" };
    const unread: RepoView = { ...view([]), notes: ["Issues could not be read"] };
    const s = newAlerts(newAlerts(NO_ALERTS, [lost], START).state, [unread], START).state;
    assert.equal(s.repos.size, 0);
    assert.deepEqual(newAlerts(s, [view([issue(1, OLD), issue(2, NEW)])], START).alerts.map((a) => a.key), ["o/r#2"]);
  });
  it("the title is one line cut at 80 characters", () => {
    const [a] = newAlerts(NO_ALERTS, [view([issue(6, NEW, `line one\nline two ${"x".repeat(200)}`)])], START).alerts;
    assert.ok(a !== undefined && !a.text.includes("\n"));
    assert.ok(a.text.length < 80 + 80);
  });
});

describe("RepoAlerts (P5-061)", () => {
  const setup = () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-alerts-"));
    const codes = new PairingCodes("chat");
    const { code } = codes.create(home, { kind: "human" }, START);
    const chat = pairChat(home, codes, { channel: "telegram", chat: 42, text: code }, START)!;
    saveAutonomy(home, { kind: "human" }, [{ agent: "agents-repo", kind: "send-message", decision: "allow" }], START); // the board allows it once
    const bus = new EventBus();
    const sent: { chat: string; text: string }[] = [];
    bus.on(channelSendEvent("telegram"), (m) => void sent.push(m));
    return { home, bus, chat, sent, alerts: (h = home, b = bus) => new RepoAlerts(h, b, START) };
  };
  const settle = () => new Promise((r) => setTimeout(r, 50));

  it("sends one message per new item to the paired chat once it has written, and keeps items waiting before that", async () => {
    const { chat, sent, alerts } = setup();
    const a = alerts();
    a.onRead([view([issue(1, NEW)])]);
    await settle();
    assert.equal(sent.length, 0);
    a.remember(chat, "42");
    a.onRead([view([issue(1, NEW)], [issue(2, NEW)])]);
    await settle();
    assert.deepEqual(sent.map((m) => [m.chat, m.text]), [["42", "ZenArch: needs-board in o/r: Issue 1 https://github.com/o/r/issues/1"], ["42", "ZenArch: fetch-local request in o/r: Issue 2 https://github.com/o/r/issues/2"]]);
    a.onRead([view([issue(1, NEW)], [issue(2, NEW)])]);
    await settle();
    assert.equal(sent.length, 2);
  });
  it("without the board's allow rule the send is asked, not made", async () => {
    const { home, bus, chat, sent } = setup();
    saveAutonomy(home, { kind: "human" }, [], START);
    const a = new RepoAlerts(home, bus, START);
    a.remember(chat, "42");
    a.onRead([view([issue(1, NEW)])]);
    await settle();
    assert.equal(sent.length, 0);
  });
  it("does nothing when no telegram chat is paired", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-alerts-"));
    const bus = new EventBus();
    const sent: unknown[] = [];
    bus.on(channelSendEvent("telegram"), (m) => void sent.push(m));
    const a = new RepoAlerts(home, bus, START);
    a.remember({ id: "x", channel: "telegram" }, "42");
    a.onRead([view([issue(1, NEW)])]);
    await settle();
    assert.equal(sent.length, 0);
  });
});
