// Task P6-088: a paired chat's free-text message is journaled as `channel.message` (the chat name and the label,
// never the text) so the inbox shows it once; a decision reply is not an inbox message.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import type { ChannelMessage } from "../src/core/channel.ts";
import { handleChannelMessage } from "../src/core/channel-forward.ts";
import type { Chat } from "../src/core/chats.ts";
import { EventBus } from "../src/core/events.ts";
import { Journal } from "../src/core/journal.ts";
import { inboxView } from "../src/server/inbox-route.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const at = new Date(Date.UTC(2026, 11, 16, 12));
const chat: Chat = { id: "33333333-3333-4333-8333-333333333333", channel: "telegram", chatHash: createHash("sha256").update("telegram\n42").digest("hex"), name: "my chat", paired: at.toISOString() };
const msg = (text: string): ChannelMessage => ({ chat, chatId: "42", text, label: { level: "S2", reason: "chat text" }, at: at.toISOString() });

describe("a chat message reaches the inbox (P6-088)", () => {
  it("free text is journaled once without its text; the inbox lists it once", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-channel-inbox-"));
    dirs.push(home);
    const bus = new EventBus();
    await handleChannelMessage(home, bus, msg("please look at the build, my password is hunter2"), at);
    const recs = new Journal(home).readAll().records.filter((r) => r.type === "channel.message");
    assert.equal(recs.length, 1);
    assert.equal(recs[0]!.source, "channel:telegram");
    assert.deepEqual(recs[0]!.data, { channel: "telegram", name: "my chat", label: { level: "S2", reason: "chat text" } });
    assert.ok(!JSON.stringify(recs).includes("hunter2"), "the text is never journaled");
    const items = inboxView(home, at).items.filter((i) => i.kind === "message");
    assert.deepEqual(items.map((i) => [i.channel, i.read, i.todo]), [["channel:telegram", false, false]]);
    assert.ok(!JSON.stringify(items).includes("hunter2"));
  });

  it("a decision reply is not an inbox message", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-channel-inbox-"));
    dirs.push(home);
    await handleChannelMessage(home, new EventBus(), msg("allow ABCDEF"), at);
    assert.equal(new Journal(home).readAll().records.filter((r) => r.type === "channel.message").length, 0);
  });
});
