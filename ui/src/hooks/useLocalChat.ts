// The conversation with the local model (#132). Read once when the command tab opens and when the page
// becomes visible again; a reply arrives as a stream and is shown while it grows. Plain text only.
import { useCallback, useEffect, useRef, useState } from "react";
import { applyEvent, ASSISTANT_SAVED, getAssistant, getLocalChat, LOCAL_CHAT, sendLocal } from "../lib/assistant.ts";
import type { ChatBase, LocalEvent } from "../lib/assistant.ts";
import type { Activity } from "../lib/work-status.ts";
import type { ChatMessage } from "../lib/chat.ts";
import { codeOfText } from "../lib/error-words.ts";
import { DEFAULT_THREAD } from "../lib/newchat.ts";

export interface LocalChat {
  enabled: boolean;
  model: string;
  /** The saved setting "Model accepts images". */
  images: boolean;
  messages: ChatMessage[];
  /** The reply as it has arrived so far, or undefined when none is running. */
  streaming: string | undefined;
  /** Short reason of the last failure, or undefined. */
  error: string | undefined;
  /** What headless Claude is doing now, while a reply runs (P6-163); undefined for the local model or between replies. */
  activity: Activity | undefined;
  /** When the running reply last gave any sign (ms since epoch), or undefined when none runs. */
  heardAt: number | undefined;
  /** The stable code of that failure (docs/local-model.md, "Errors you may see"). */
  errorCode: string | undefined;
  /** The button a reply suggested, by the id of the reply (P6-131). Unknown ids are not drawn. */
  actions: Readonly<Record<string, string>>;
  /** `mode` is the permission mode of a headless Claude run (claude-choice.ts); the local model ignores it. */
  send: (text: string, files?: string[], mode?: string) => Promise<boolean>;
  /** Stop the reply that is running; the text so far stays (P6-136). */
  stop: () => void;
}

/** `base` picks the local model (default) or headless Claude: the same stream, the same threads. */
export function useLocalChat(thread = DEFAULT_THREAD, base: ChatBase = LOCAL_CHAT): LocalChat {
  const [enabled, setEnabled] = useState(false);
  const [model, setModel] = useState("");
  const [images, setImages] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState<string>();
  const [error, setError] = useState<string>();
  const [errorCode, setErrorCode] = useState<string>();
  const [activity, setActivity] = useState<Activity>();
  const [heardAt, setHeardAt] = useState<number>();
  const [actions, setActions] = useState<Record<string, string>>({});
  // Text that came and was stopped or cut off: the server did not keep it, so the page does (until the thread changes).
  const [kept, setKept] = useState<ChatMessage[]>([]);
  const running = useRef(false);
  const abort = useRef<AbortController>(undefined);

  useEffect(() => {
    let alive = true;
    const read = () => {
      if (document.visibilityState !== "visible" || running.current) return;
      if (base === LOCAL_CHAT) void getAssistant().then((r) => { if (alive && r.ok) setImages(r.value.local.images); });
      void getLocalChat(fetch, thread, base).then((r) => {
        if (!alive || !r.ok || running.current) return;
        setEnabled(r.value.enabled);
        setModel(r.value.model);
        setMessages(r.value.messages);
      });
    };
    setMessages([]);
    setKept([]);
    setActions({});
    read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener(ASSISTANT_SAVED, read); // the Settings or welcome card saved: the target may be on now
    return () => { alive = false; document.removeEventListener("visibilitychange", read); window.removeEventListener(ASSISTANT_SAVED, read); };
  }, [thread, base]);

  const send = useCallback(async (text: string, files: string[] = [], mode?: string): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    const mine = new AbortController();
    abort.current = mine;
    setError(undefined);
    setErrorCode(undefined);
    setStreaming("");
    setActivity(undefined);
    setHeardAt(Date.now());
    let ok = true;
    let sofar = "";
    let suggested: string | undefined;
    await sendLocal(text, (e) => {
      setHeardAt(Date.now());
      if (e.kind === "activity") return setActivity(e.activity);
      if (e.kind === "delta") { sofar += e.text; setStreaming((s) => (s ?? "") + e.text); }
      else if (e.kind === "action") suggested = e.id;
      else if (e.kind === "reply") {
        setStreaming(undefined);
        if (suggested !== undefined) { const id = e.message.id; const action = suggested; setActions((a) => ({ ...a, [id]: action })); }
      } else if (e.kind === "error") {
        const stopped = e.code === "stopped";
        if (sofar.trim() !== "") setKept((k) => [...k, { id: `kept-${Date.now()}`, dir: "out", text: sofar, at: new Date().toISOString() }]);
        if (stopped) return;
        ok = false;
        setError(e.error);
        setErrorCode(e.code ?? codeOfText(e.error));
      }
      setMessages((all) => applyEvent(all, e));
    }, fetch, mine.signal, files, thread, base, mode);
    setStreaming(undefined);
    setActivity(undefined);
    setHeardAt(undefined);
    running.current = false;
    return ok;
  }, [thread, base]);

  const stop = useCallback(() => { abort.current?.abort(); }, []);
  const shown = kept.length === 0 ? messages : [...messages, ...kept.filter((k) => !messages.some((m) => m.id === k.id))].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return { enabled, model, images, messages: shown, streaming, error, errorCode, actions, send, stop, activity, heardAt };
}
