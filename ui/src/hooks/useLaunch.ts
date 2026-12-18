// Start a new Claude Code chat session from the page (#162): read the folders, pick one, open the terminal,
// then wait until a session that was not live before shows a chat channel. The wait reads GET /api/chat every
// 2 s while the page is visible and stops after 3 minutes. The browser never sends a path, only an index.
import { readChoice } from "../lib/claude-choice.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseReady } from "../lib/chat.ts";
import { getLaunchInfo, launchChat, newSessionId, pickFolder, WAIT_MAX_MS, WAIT_POLL_MS } from "../lib/newchat.ts";
import type { LaunchInfo } from "../lib/newchat.ts";

/** `advanced`: Claude chat needs a visible terminal here; the person is asked before one opens. */
export type Phase = "form" | "opening" | "waiting" | "timeout" | "copy" | "advanced";

export interface Launch {
  info: LaunchInfo | undefined;
  /** Why the info or an action failed, in the server's words (or "offline"). */
  error: string | undefined;
  phase: Phase;
  folder: number;
  setFolder: (i: number) => void;
  choose: () => void;
  picking: boolean;
  /** `advanced`: start through the development path, in a visible terminal (only from "Advanced: Claude in a terminal"). */
  open: (advanced?: boolean) => void;
  /** The window runs in the background, or a terminal was opened in front. */
  minimized: boolean;
  /** The line to copy when no terminal can be opened. */
  copy: string | undefined;
  /** Go back to the form (after a timeout). */
  retry: () => void;
}

async function readLive(): Promise<string[] | undefined> {
  try {
    const res = await fetch("/api/chat", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? parseReady(await res.text()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

export function useLaunch(onReady: (id: string) => void): Launch {
  const [info, setInfo] = useState<LaunchInfo>();
  const [error, setError] = useState<string>();
  const [phase, setPhase] = useState<Phase>("form");
  const [folder, setFolder] = useState(0);
  const [picking, setPicking] = useState(false);
  const [copy, setCopy] = useState<string>();
  const [minimized, setMinimized] = useState(false);
  const before = useRef<ReadonlySet<string>>(new Set());
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    let alive = true;
    void getLaunchInfo().then((r) => { if (!alive) return; if (r.ok) setInfo(r.value); else setError(r.error); });
    return () => { alive = false; };
  }, []);

  const choose = useCallback(() => {
    setPicking(true);
    setError(undefined);
    void pickFolder().then((r) => {
      setPicking(false);
      if (!r.ok) setError(r.error);
      else if (!r.value.cancelled) {
        const { folders } = r.value;
        setInfo((i) => (i ? { ...i, folders } : i));
        setFolder(0);
      }
    });
  }, []);

  const open = useCallback((advanced = false) => {
    setError(undefined);
    setPhase("opening");
    void (async () => {
      before.current = new Set((await readLive()) ?? []);
      const r = await launchChat(folder, fetch, { ...readChoice(), ...(advanced ? { advanced: true } : {}) });
      if (!r.ok) { setError(r.error); setPhase("form"); }
      else if (!r.value.ok) { if ("advanced" in r.value) setPhase("advanced"); else { setCopy(r.value.copy); setPhase("copy"); } }
      else { setMinimized(r.value.minimized); setPhase("waiting"); }
    })();
  }, [folder]);

  useEffect(() => {
    if (phase !== "waiting") return;
    const started = Date.now();
    let alive = true;
    const pass = async () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - started >= WAIT_MAX_MS) { setPhase("timeout"); return; }
      const live = await readLive();
      const id = live === undefined ? undefined : newSessionId(before.current, live);
      if (alive && id !== undefined) ready.current(id);
    };
    const timer = window.setInterval(() => void pass(), WAIT_POLL_MS);
    const stop = window.setTimeout(() => setPhase("timeout"), WAIT_MAX_MS);
    return () => { alive = false; window.clearInterval(timer); window.clearTimeout(stop); };
  }, [phase]);

  return { info, error, phase, folder, setFolder, choose, picking, open, minimized, copy, retry: () => setPhase("form") };
}
