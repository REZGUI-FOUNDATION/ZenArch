// Channel mode of `zenarch mcp` (#115): link this process to its Claude Code session, forward new
// inbox lines to Claude as channel notifications, and offer the zenarch_reply tool.
import { statSync } from "node:fs";
import type { ChatMessage } from "../core/chat.ts";
import { appendOutbox, isValidSessionId, MAX_TEXT, readInboxFrom, removeLink, writeLink } from "../core/chat.ts";
import { resolveInside } from "../core/paths.ts";
import { auditHeld, gateText } from "../core/send-gate.ts";
import { DESTINATIONS } from "../core/sensitivity.ts";
import { readUpload } from "../core/uploads.ts";
import { ArgError, type Tool } from "./protocol.ts";
import type { Send, StartChannel } from "./stdio.ts";

/** The session id when channel mode is on (ZENARCH_CHAT=1 and a valid CLAUDE_CODE_SESSION_ID), else undefined. */
export function channelSession(env: Readonly<Record<string, string | undefined>> = process.env): string | undefined {
  const id = env["CLAUDE_CODE_SESSION_ID"];
  return env["ZENARCH_CHAT"] === "1" && isValidSessionId(id) ? id : undefined;
}

/** The only tool that writes: it appends to the outbox of this session. */
export function replyTool(home: string, sessionId: string): Tool {
  return {
    name: "zenarch_reply",
    title: "Reply to the board",
    description: "Send a reply to the board in the ZenArch cockpit chat. Use the chat_id of the <channel> message you answer.",
    inputSchema: {
      type: "object",
      properties: { chat_id: { type: "string" }, text: { type: "string", minLength: 1, maxLength: MAX_TEXT } },
      required: ["chat_id", "text"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run(args) {
      for (const key of Object.keys(args)) if (key !== "chat_id" && key !== "text") throw new ArgError(`Unknown argument: ${key}`);
      const { chat_id: chatId, text } = args;
      if (typeof chatId !== "string" || chatId !== sessionId) throw new ArgError("chat_id must be the chat_id of the channel message");
      if (typeof text !== "string" || text.trim() === "" || text.length > MAX_TEXT) throw new ArgError(`text must be 1 to ${MAX_TEXT} characters`);
      appendOutbox(home, sessionId, undefined, text);
      return "sent";
    },
  };
}

/** The message text, plus the local paths of its attachments (#142) so Claude can read them with its file tools. */
export function contentOf(home: string, sessionId: string, m: ChatMessage): string {
  const paths = (m.files ?? []).map((f) => readUpload(home, sessionId, f.id)?.path).filter((p): p is string => p !== undefined);
  return paths.length === 0 ? m.text : `${m.text}\n\nAttached files (local paths, read them with your file tools):\n${paths.map((p) => `- ${p}`).join("\n")}`;
}

/** The pump to pass to serveStdio. Starts at the current end of the inbox: old messages are not replayed. */
export function channelPump(home: string, sessionId: string, cwd: string = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd()): StartChannel {
  return (send: Send) => {
    const inbox = resolveInside(home, `chat/${sessionId}/inbox.jsonl`);
    let offset = 0;
    try {
      offset = statSync(inbox).size;
    } catch {
      // silent: no inbox yet
    }
    // The link goes up only after the start offset is read, so a message sent right after it is not skipped.
    writeLink(home, { sessionId, pid: process.pid, cwd, startedAt: new Date().toISOString() });
    const drain = (): void => {
      const { messages, nextOffset } = readInboxFrom(home, sessionId, offset);
      offset = nextOffset;
      for (const m of messages) {
        // P4-032: protected data (S3) in a board message is held before it reaches the session; audited.
        const out = gateText(contentOf(home, sessionId, m), "chat", DESTINATIONS["agent-session"]!);
        if (out.held) auditHeld(home, DESTINATIONS["agent-session"]!, out.held, { message: m.id });
        send({ jsonrpc: "2.0", method: "notifications/claude/channel", params: { content: out.text, meta: { chat_id: sessionId } } });
      }
    };
    // Poll from our own offset, not fs.watchFile: its first stat is async, so a message written before it
    // landed was taken as the baseline and never reported (P1-068). The read is a cheap stat when nothing is new.
    const timer = setInterval(drain, 500);
    let stopped = false;
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
      removeLink(home, sessionId);
    };
    const onSignal = (): void => {
      stop();
      process.exit(0);
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    return stop;
  };
}
