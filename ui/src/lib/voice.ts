// Voice dictation with the browser's own speech service (#142). No server, no dependency: ZenArch only
// receives the text that ends up in the message box. The pure parts live here; the hook is hooks/useVoice.ts.
import type { Key } from "./i18n.ts";
import type { Lang } from "./i18n.ts";

/** The small part of the Web Speech API that is used (the DOM lib has no types for it). */
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
export interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: { isFinal: boolean; 0: { transcript: string } } };
}
export type RecognitionCtor = new () => Recognition;
export interface SpeechHost { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }

export const recognitionOf = (win: SpeechHost): RecognitionCtor | undefined => win.SpeechRecognition ?? win.webkitSpeechRecognition;
export const speechSupported = (win: SpeechHost): boolean => recognitionOf(win) !== undefined;

/** The dictation language follows the language of the screen. */
export const voiceLang = (ui: Lang): "ar-DZ" | "en-US" => (ui === "ar" ? "ar-DZ" : "en-US");

/** Join a spoken piece to the text before it with one space (no space at the start or after a new line). */
export function joinText(before: string, piece: string): string {
  const p = piece.trim();
  if (p === "") return before;
  return before === "" || /\s$/.test(before) ? before + p : `${before} ${p}`;
}

/** The draft after the final text is added, and the interim text that is still being guessed. */
export function mergeTranscript(before: string, interim: string, final: string): { draft: string; interim: string } {
  return { draft: joinText(before, final), interim: interim.trim() };
}

/** Split the new results of one event into the final text and the interim text. */
export function readResults(e: RecognitionEvent): { final: string; interim: string } {
  let final = "";
  let interim = "";
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const r = e.results[i];
    const text = r?.[0]?.transcript ?? "";
    if (r?.isFinal) final += text;
    else interim += text;
  }
  return { final: final.trim(), interim: interim.trim() };
}

/** The message for a recognition error code. */
export function errorKey(code: string): Key {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed": return "voice.denied";
    case "network": return "voice.network";
    case "no-speech": return "voice.noSpeech";
    case "audio-capture": return "voice.noMic";
    default: return "voice.failed";
  }
}
