// The conversation with the local model (#132). Read once when the command tab opens and when the page
// becomes visible again; a reply arrives as a stream and is shown while it grows. Plain text only.
import { useCallback, useEffect, useRef, useState } from "react";
import { applyEvent, ASSISTANT_SAVED, getAssistant, getLocalChat, sendLocal } from "../lib/assistant.ts";
import type { LocalEvent } from "../lib/assistant.ts";
import type { ChatMessage } from "../lib/chat.ts";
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
  send: (text: string, files?: string[]) => Promise<boolean>;
}

export function useLocalChat(thread = DEFAULT_THREAD): LocalChat {
  const [enabled, setEnabled] = useState(false);
  const [model, setModel] = useState("");
  const [images, setImages] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState<string>();
  const [error, setError] = useState<string>();
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    const read = () => {
      if (document.visibilityState !== "visible" || running.current) return;
      void getAssistant().then((r) => { if (alive && r.ok) setImages(r.value.local.images); });
      void getLocalChat(fetch, thread).then((r) => {
        if (!alive || !r.ok || running.current) return;
        setEnabled(r.value.enabled);
        setModel(r.value.model);
        setMessages(r.value.messages);
      });
    };
    setMessages([]);
    read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener(ASSISTANT_SAVED, read); // the Settings or welcome card saved: the target may be on now
    return () => { alive = false; document.removeEventListener("visibilitychange", read); window.removeEventListener(ASSISTANT_SAVED, read); };
  }, [thread]);

  const send = useCallback(async (text: string, files: string[] = []): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setError(undefined);
    setStreaming("");
    let ok = true;
    await sendLocal(text, (e) => {
      if (e.kind === "delta") setStreaming((s) => (s ?? "") + e.text);
      else if (e.kind === "reply") setStreaming(undefined);
      else if (e.kind === "error") { ok = false; setError(e.error); }
      setMessages((all) => applyEvent(all, e));
    }, fetch, undefined, files, thread);
    setStreaming(undefined);
    running.current = false;
    return ok;
  }, [thread]);

  return { enabled, model, images, messages, streaming, error, send };
}
