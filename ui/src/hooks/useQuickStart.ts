// The box is always on (P1-048): when no Claude chat is open, the first message starts one. It opens a
// new session in the last folder (or asks for a folder once when none is saved), waits for its chat
// channel, selects it and sends the message. Same server routes and checks as New chat (#162).
import { useCallback, useRef, useState } from "react";
import { readChoice } from "../lib/claude-choice.ts";
import { parseReady, sendChat } from "../lib/chat.ts";
import { folderBase, getLaunchInfo, launchChat, newSessionId, pickFolder, WAIT_MAX_MS, WAIT_POLL_MS } from "../lib/newchat.ts";

export type QuickState = { step: "idle" } | { step: "starting"; folder: string } | { step: "failed"; why: string };

async function readLive(): Promise<string[] | undefined> {
  try {
    const res = await fetch("/api/chat", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? parseReady(await res.text()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

const pause = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

/** `onReady` selects the new session; `onSent` gets the server's copy of the first message. */
export function useQuickStart(onReady: (id: string) => void) {
  const [state, setState] = useState<QuickState>({ step: "idle" });
  const ready = useRef(onReady);
  ready.current = onReady;

  /** Start a chat and send `text`; resolves true when the message was delivered to the new session. */
  const start = useCallback(async (text: string, files: string[] = []): Promise<boolean> => {
    const fail = (why: string): false => { setState({ step: "failed", why }); return false; };
    const info = await getLaunchInfo();
    if (!info.ok) return fail(info.error);
    if (info.value.terminal === null) return fail("noTerminal");
    let folders = info.value.folders;
    if (folders.length === 0) {
      const picked = await pickFolder();
      if (!picked.ok) return fail(picked.error);
      if (picked.value.cancelled) { setState({ step: "idle" }); return false; }
      folders = picked.value.folders;
    }
    setState({ step: "starting", folder: folderBase(folders[0] ?? "") });
    const before = new Set((await readLive()) ?? []);
    const launched = await launchChat(0, fetch, readChoice());
    if (!launched.ok) return fail(launched.error);
    if (!launched.value.ok) return fail("advanced" in launched.value ? "noChannel" : "noTerminal");
    const until = Date.now() + WAIT_MAX_MS;
    while (Date.now() < until) {
      await pause(WAIT_POLL_MS);
      const live = await readLive();
      const id = live === undefined ? undefined : newSessionId(before, live);
      if (id === undefined) continue;
      ready.current(id);
      const sent = await sendChat(id, text, files);
      setState({ step: "idle" });
      return sent.ok || fail(sent.why ?? "offline");
    }
    return fail("timeout");
  }, []);

  return { state, start };
}
