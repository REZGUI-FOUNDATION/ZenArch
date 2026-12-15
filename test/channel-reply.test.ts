// Task P6-024: a decision answered from a paired chat, as the human of that chat; never L3.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { channelSendEvent, type ChannelMessage } from "../src/core/channel.ts";
import { decisionRefs } from "../src/core/channel-notice.ts";
import { answerFromChat, HELP, parseReply, replyToChat } from "../src/core/channel-reply.ts";
import type { Chat } from "../src/core/chats.ts";
import { EventBus } from "../src/core/events.ts";

const at = new Date(Date.UTC(2026, 11, 15, 12, 0));
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const chat: Chat = { id: "33333333-3333-4333-8333-333333333333", channel: "telegram", chatHash: "a".repeat(64), name: "telegram chat aaaaaa", paired: at.toISOString() };
const msg = (text: string): ChannelMessage => ({ chat, chatId: "42", text, label: { level: "S2", reason: "chat text" }, at: at.toISOString() });
const audit = (h: string) =>
  readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; target: string; detail: Record<string, unknown> }));

function waiting(): { home: string; refs: Map<string, string> } {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-reply-"));
  mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
  const put = (id: string, tool: string, file: string) =>
    writeFileSync(path.join(home, "decisions", "pending", `${id}.json`), JSON.stringify({ v: 1, id, ts: at.toISOString(), expires: new Date(at.getTime() + 60_000).toISOString(), tool_name: tool, tool_input: { file_path: file }, cwd: "/proj", session_id: "s1" }));
  put(A, "Edit", "/proj/a.ts");
  put(B, "Write", "/proj/.claude/settings.json");
  return { home, refs: decisionRefs([A, B]) };
}

describe("a reply from a paired chat (P6-024)", () => {
  it("reads allow and deny with a reason, and nothing else", () => {
    assert.deepEqual(parseReply(" Allow abcdef "), { behavior: "allow", ref: "ABCDEF" });
    assert.deepEqual(parseReply("deny ABCDEF not now"), { behavior: "deny", ref: "ABCDEF", reason: "not now" });
    for (const t of ["allow", "allow ABCDE", "allow ABCDEF please", "yes ABCDEF", `deny ABCDEF ${"x".repeat(501)}`]) assert.deepEqual(parseReply(t), { help: true }, t);
  });

  it("answers an L1 decision as the chat's human, audited first; refuses L3; a second answer is late", () => {
    const { home, refs } = waiting();
    assert.equal(answerFromChat(home, msg(`deny ${refs.get(A)} not now`), at), `${refs.get(A)}: denied.`);
    const answer = JSON.parse(readFileSync(path.join(home, "decisions", "answers", `${A}.json`), "utf8")) as { behavior: string; message: string };
    assert.deepEqual([answer.behavior, answer.message], ["deny", "not now"]);
    const line = audit(home).find((e) => e.action === "decision.answer")!;
    assert.deepEqual([line.target, line.detail["source"], line.detail["channel"], line.detail["risk"]], [A, `chat:${chat.id}`, "telegram", "L1"]);
    assert.match(answerFromChat(home, msg(`allow ${refs.get(B)}`), at), /needs the cockpit/);
    assert.equal(existsSync(path.join(home, "decisions", "answers", `${B}.json`)), false);
    assert.equal(audit(home).at(-1)!.action, "decision.refused");
    assert.match(answerFromChat(home, msg(`allow ${refs.get(A)}`), at), /nothing waits/);
    assert.equal(answerFromChat(home, msg("hello"), at), HELP);
  });

  it("sends the reply back to the same chat through the channel contract", async () => {
    const { home, refs } = waiting();
    mkdirSync(path.join(home, "control"), { recursive: true });
    writeFileSync(path.join(home, "control", "chats.json"), JSON.stringify({ v: 1, items: [{ ...chat, chatHash: createHash("sha256").update("telegram\n42").digest("hex") }] }));
    const bus = new EventBus();
    const sent: unknown[] = [];
    bus.on(channelSendEvent("telegram"), (m) => void sent.push(m));
    assert.equal((await replyToChat(home, bus, msg(`allow ${refs.get(A)}`), at)).outcome, "done");
    assert.deepEqual(sent, [{ chat: "42", text: `${refs.get(A)}: allowed.` }]);
  });
});
