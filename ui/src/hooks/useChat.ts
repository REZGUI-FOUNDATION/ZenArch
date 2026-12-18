// Which sessions have a live chat channel, and the conversation of the selected one.
// The live list is read when the situation report changes (the SSE signal); while a chat-capable session is
// selected and the page is visible, both are read every 2 s. A hidden page reads nothing.
import { useCallback, useEffect, useState } from "react";
import type { ChatMessage } from "../lib/chat.ts";
import { parseConversation, parseLive, parseStates, POLL_MS } from "../lib/chat.ts";
import type { SessionLine } from "../lib/usage-line.ts";

export interface Chat {
  live: ReadonlySet<string>;
  /** The proven state of each live session (chat-ready.ts): ready, busy, checking, no-answer, starting. */
  states: Readonly<Record<string, string>>;
  messages: ChatMessage[];
  /** The working folder of the selected session, when its channel reports one. */
  cwd: string | null;
  /** The git branch of that folder (P1-036), or null. */
  branch: string | null;
  /** What the session's status line last said (P1-045). */
  line: SessionLine | undefined;
  /** Read the conversation now (after a send). */
  refresh: () => void;
  /** Add a message the server just confirmed, without waiting for the next read. */
  append: (m: ChatMessage) => void;
}

const NONE: ReadonlySet<string> = new Set();

export function useChat(selected: string | undefined, signal: string): Chat {
  const [live, setLive] = useState<ReadonlySet<string>>(NONE);
  const [states, setStates] = useState<Readonly<Record<string, string>>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cwd, setCwd] = useState<string | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const [line, setLine] = useState<SessionLine>();
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const append = useCallback((m: ChatMessage) => setMessages((all) => (all.some((x) => x.id === m.id) ? all : [...all, m])), []);
  const capable = selected !== undefined && live.has(selected);

  useEffect(() => {
    let alive = true;
    const read = async (path: string) => {
      const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
      return res.ok ? res.text() : undefined;
    };
    const readLive = () => read("/api/chat").then((text) => {
      const ids = text === undefined ? undefined : parseLive(text);
      if (alive && text !== undefined) { const s = parseStates(text); setStates((old) => (JSON.stringify(old) === JSON.stringify(s) ? old : s)); }
      if (alive && ids) setLive((old) => (old.size === ids.length && ids.every((id) => old.has(id)) ? old : new Set(ids)));
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer; the next pass asks again
    }).catch(() => undefined);
    const readMessages = (id: string) => read(`/api/chat?session=${encodeURIComponent(id)}`).then((text) => {
      const c = text === undefined ? undefined : parseConversation(text);
      if (alive && c) { setMessages(c.messages); setCwd(c.cwd); setBranch(c.branch); setLine(c.line); }
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer; the next pass asks again
    }).catch(() => undefined);
    const pass = () => {
      if (document.visibilityState !== "visible") return;
      void readLive();
      if (capable && selected !== undefined) void readMessages(selected);
    };
    void readLive();
    if (capable && selected !== undefined) void readMessages(selected);
    if (selected === undefined) return () => { alive = false; };
    const timer = window.setInterval(pass, POLL_MS);
    document.addEventListener("visibilitychange", pass);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", pass);
    };
  }, [selected, capable, signal, tick]);

  useEffect(() => { setMessages([]); setCwd(null); setBranch(null); setLine(undefined); }, [selected]);
  return { live, states, messages: capable ? messages : [], cwd: capable ? cwd : null, branch: capable ? branch : null, line: capable ? line : undefined, refresh, append };
}
