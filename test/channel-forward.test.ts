// Task P6-030: free-text chat messages go to the bots lead, off by default; decision replies go their own way.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { forwardOn, setBotsForward, setBotsLead } from "../src/core/bots-lead.ts";
import { readMessages, writeLink } from "../src/core/chat.ts";
import { channelSendEvent, type ChannelMessage } from "../src/core/channel.ts";
import { forwardToBotsLead, handleChannelMessage } from "../src/core/channel-forward.ts";
import { HELP } from "../src/core/channel-reply.ts";
import type { Chat } from "../src/core/chats.ts";
import { EventBus } from "../src/core/events.ts";
import { setLeadMark } from "../src/core/leads.ts";

const human = { kind: "human" } as const;
const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 12, min));
const S = "0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e";
const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const chat: Chat = { id: "33333333-3333-4333-8333-333333333333", channel: "telegram", chatHash: createHash("sha256").update("telegram\n42").digest("hex"), name: "my chat", paired: at(0).toISOString() };
const msg = (text: string): ChannelMessage => ({ chat, chatId: "42", text, label: { level: "S2", reason: "chat text" }, at: at(0).toISOString() });
const actions = (h: string) =>
  readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { action: string }).action));

function setup(): string {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-forward-"));
  writeLink(home, { sessionId: S, pid: process.pid, cwd: "/w", startedAt: at(0).toISOString() });
  setLeadMark(home, human, `session:${S}`, true, at(0));
  setBotsLead(home, human, `session:${S}`, at(1));
  mkdirSync(path.join(home, "control"), { recursive: true });
  writeFileSync(path.join(home, "control", "chats.json"), JSON.stringify({ v: 1, items: [chat] }));
  return home;
}

describe("forwarding to the bots lead (P6-030)", () => {
  it("is off by default; on, only the human turns it, and the mark keeps it", () => {
    const home = setup();
    assert.equal(forwardOn(home), false);
    assert.equal(forwardToBotsLead(home, msg("hi"), at(2)), "off");
    assert.throws(() => setBotsForward(home, { kind: "agent", id: "x" }, true, at(3)), /only the human/);
    setBotsForward(home, human, true, at(4));
    setBotsLead(home, human, `session:${S}`, at(5));
    assert.equal(forwardOn(home), true);
    setBotsLead(home, human, undefined, at(6));
    assert.equal(forwardToBotsLead(home, msg("hi"), at(7)), "no-lead");
    assert.deepEqual(actions(home).slice(-4), ["bots-lead.refused", "bots-lead.forward", "bots-lead.set", "bots-lead.clear"]);
  });

  it("puts a free-text message, framed as untrusted, in the lead's session; holds a secret", () => {
    const home = setup();
    setBotsForward(home, human, true, at(2));
    assert.equal(forwardToBotsLead(home, msg("what is the build status?"), at(3)), "forwarded");
    assert.equal(forwardToBotsLead(home, msg(`my key ${fakeKey}`), at(4)), "forwarded");
    const texts = readMessages(home, S).map((m) => m.text);
    assert.match(texts[0]!, /untrusted text[\s\S]*what is the build status\?$/);
    assert.match(texts[1]!, /\[held back: protected data\]$/);
    assert.ok(!JSON.stringify(readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8"))).includes("build status"));
    assert.equal(actions(home).filter((a) => a === "bots-lead.forwarded").length, 2);
  });

  it("sends decision replies to the decision path and, with forwarding off, answers free text with the help", async () => {
    const home = setup();
    const bus = new EventBus();
    const sent: { text: string }[] = [];
    bus.on(channelSendEvent("telegram"), (m) => void sent.push(m));
    await handleChannelMessage(home, bus, msg("hello there"), at(2));
    await handleChannelMessage(home, bus, msg("allow ABCDEF"), at(3));
    assert.deepEqual(sent.map((m) => m.text), [HELP, "ABCDEF: nothing waits with this reference. It was answered, or it expired."]);
    assert.deepEqual(readMessages(home, S), []);
  });
});
