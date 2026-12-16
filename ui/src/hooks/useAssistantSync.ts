// Keep the assistant choice in the ZenArch home too (#132), not only in this browser.
// On load: a choice saved on the server fills an empty browser choice. After that, a new choice in the browser
// (welcome card or Settings) is saved to the server once; an unchanged choice sends nothing.
import { useEffect, useRef, useState } from "react";
import { getAssistant, isPhoneDoor, saveAssistant } from "../lib/assistant.ts";
import type { AssistantChoice } from "../lib/assistant.ts";
import type { Assistant } from "../lib/prefs.ts";

export const toServer = (a: Assistant): AssistantChoice => (a === "local" ? "local" : "claude");
export const fromServer = (c: AssistantChoice): Assistant => (c === "local" ? "local" : "claude-channels");

export function useAssistantSync(pref: Assistant | undefined, setPref: (a: Assistant) => void): { ready: boolean; offered: boolean } {
  // True once the server answered (or failed): only then is "no choice yet" a fact.
  const [ready, setReady] = useState(false);
  // A paired phone's listener has no assistant settings (404): nothing to choose there, and no chat to start (P6-005).
  const [offered, setOffered] = useState(true);
  // undefined: not read yet; null: read, nothing saved there.
  const server = useRef<AssistantChoice | null | undefined>(undefined);
  const latest = useRef(pref);
  latest.current = pref;

  const push = () => {
    const p = latest.current;
    if (p === undefined || server.current === undefined || server.current === toServer(p)) return;
    server.current = toServer(p);
    void saveAssistant({ choice: toServer(p) });
  };

  useEffect(() => {
    let alive = true;
    void getAssistant().then((r) => {
      if (!alive) return;
      if (!r.ok) { setOffered(!isPhoneDoor(r.error)); setReady(true); return; }
      server.current = r.value.choice ?? null;
      if (latest.current === undefined && r.value.choice !== undefined) setPref(fromServer(r.value.choice));
      else push();
      setReady(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(push, [pref]);
  return { ready, offered };
}
