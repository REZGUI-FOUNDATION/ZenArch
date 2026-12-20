// /api/chat (#115): the cockpit chat. GET lists live chats or reads one conversation; POST sends one
// message to a live Claude Code session. The token check runs before routes (http.ts); the checks
// here add what a write needs: a same-origin Origin, JSON only, a size limit and a live link.
// Every accepted message goes to the audit log (ids and length only; the text stays in the inbox).
import { randomUUID } from "node:crypto";
import { AuditLog } from "../core/audit.ts";
import { CONTACT_DIRECT } from "../core/contact.ts";
import { recordSignal } from "../core/signals.ts";
import type { ChatFile } from "../core/chat.ts";
import { MAX_FILES_PER_MESSAGE, readUpload } from "../core/uploads.ts";
import { chatStates, sendProbe, sessionState } from "../core/chat-ready.ts";
import { appendInbox, isLive, isValidSessionId, listLiveChats, readLink, MAX_TEXT, readMessages } from "../core/chat.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";
import { readSessionLine } from "./source.ts";
import { readBranch } from "../core/git-branch.ts";

export function chatRoute(home: string): Route {
  let audit: AuditLog | undefined;
  return async (req, res, url) => {
    if (url.pathname === "/api/chat/recheck" && req.method === "POST") {
      // One more check message to a live session (the "check again" button); never the text of the board.
      const body = await readJsonWrite(req, res);
      if (body === undefined) return true;
      // `null`, a number or an array is valid JSON but not a request: 400, never a TypeError and a 500 (#794).
      if (body === null || typeof body !== "object" || Array.isArray(body)) return reply(res, 400, { error: "the body is a JSON object" });
      const id = (body as { session?: unknown }).session;
      if (!isValidSessionId(id) || !isLive(home, id)) return reply(res, 409, { error: "no live chat for this session" });
      sendProbe(home, id, Date.now(), true);
      return reply(res, 200, { state: sessionState(home, id, Date.now()) });
    }
    if (url.pathname !== "/api/chat") return false;
    if (req.method === "GET" || req.method === "HEAD") {
      const session = url.searchParams.get("session");
      if (session === null) return reply(res, 200, { live: listLiveChats(home), states: chatStates(home, Date.now()) });
      if (!isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
      const live = isLive(home, session);
      // The working folder (#142) only while the session runs: its link.json is the source.
      const cwd = live ? (readLink(home, session)?.cwd ?? null) : null;
      const line = live ? (readSessionLine(home, session) ?? null) : null;
      // P1-036: the folder's git branch for the footer, read from its .git files.
      const branch = typeof cwd === "string" ? (readBranch(cwd) ?? null) : null;
      return reply(res, 200, { session, live, cwd, branch, line, state: sessionState(home, session, Date.now()), messages: readMessages(home, session) });
    }
    // POST (guard.ts lets nothing else through on this path)
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const { session, text, files } = (typeof body === "object" && body !== null ? body : {}) as { session?: unknown; text?: unknown; files?: unknown };
    if (!isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
    if (typeof text !== "string" || text.trim() === "" || text.length > MAX_TEXT) return reply(res, 400, { error: `text must be 1 to ${MAX_TEXT} characters` });
    if (files !== undefined && (!Array.isArray(files) || files.length > MAX_FILES_PER_MESSAGE)) return reply(res, 400, { error: `files must be a list of at most ${MAX_FILES_PER_MESSAGE} upload ids` });
    const attached: ChatFile[] = [];
    for (const fid of files ?? []) {
      const u = readUpload(home, session, fid);
      if (u === undefined) return reply(res, 400, { error: "unknown upload id" });
      attached.push({ id: u.id, name: u.name, size: u.size, kind: u.kind });
    }
    if (!isLive(home, session)) return reply(res, 409, { error: "no live chat for this session" });
    const id = randomUUID();
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action: "chat.send", target: session, detail: { message: id, length: text.length } });
    const message = appendInbox(home, session, text, id, attached);
    // P1-077: the centre contacted this one session directly. Still a route through ZenArch (rule 14): bus, audit, journal.
    // The message is already delivered, so a failed signal only costs the red link on the map.
    await recordSignal(home, CONTACT_DIRECT, { target: `s:${session}`, via: "chat" }, { actor: "board", target: session }).catch((error: unknown) => console.error("[zenarch] direct contact not recorded:", error));
    return reply(res, 201, { message });
  };
}
