// Dictation with the browser's speech service (#142). Final text is handed to `onFinal` (the caller appends it
// to the draft), interim text is only shown. It stops on send, on Esc and when the page is hidden or loses focus.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang, Key } from "../lib/i18n.ts";
import { errorKey, readResults, recognitionOf, voiceLang } from "../lib/voice.ts";
import type { Recognition, SpeechHost } from "../lib/voice.ts";

export interface Voice {
  listening: boolean;
  interim: string;
  /** i18n key of the last error, or undefined. */
  error: Key | undefined;
  start: () => void;
  stop: () => void;
}

export function useVoice(lang: Lang, onFinal: (text: string) => void): Voice {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<Key>();
  const rec = useRef<Recognition | undefined>(undefined);
  const final = useRef(onFinal);
  final.current = onFinal;

  const stop = useCallback(() => {
    rec.current?.stop();
    rec.current = undefined;
    setListening(false);
    setInterim("");
  }, []);

  const start = useCallback(() => {
    if (rec.current) return;
    const Ctor = recognitionOf(window as unknown as SpeechHost);
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = voiceLang(lang);
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      const { final: f, interim: i } = readResults(e);
      if (f !== "") final.current(f);
      setInterim(i);
    };
    r.onerror = (e) => { if (e.error !== "aborted") setError(errorKey(e.error)); };
    r.onend = () => { if (rec.current === r) { rec.current = undefined; setListening(false); setInterim(""); } };
    setError(undefined);
    try {
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      setError("voice.failed");
    }
  }, [lang]);

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent): void => { if (e.key === "Escape") stop(); };
    const onHide = (): void => { if (document.visibilityState === "hidden") stop(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", onHide);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("blur", stop); document.removeEventListener("visibilitychange", onHide); };
  }, [listening, stop]);
  useEffect(() => () => rec.current?.abort(), []);

  return { listening, interim, error, start, stop };
}
