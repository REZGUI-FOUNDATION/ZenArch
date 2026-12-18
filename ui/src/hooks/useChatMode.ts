// The permission mode of the headless Claude chat (P1-046), kept in step with the top bar's godmode (board 18/12/2026: one
// switch). Picking Bypass under the box (after its own warning) turns godmode on; leaving it turns godmode off; the top bar
// turning godmode on or off moves the chat's mode with it. Each side shows its own warning once; the server's answer decides.
import { useEffect, useRef, useState } from "react";
import { godmodeAfterPick, modeAfterGodmode, readChoice, saveMode } from "../lib/claude-choice.ts";
import type { Mode } from "../lib/claude-choice.ts";
import { setGodmode } from "../lib/godmode.ts";
import type { ModeResult } from "../lib/godmode.ts";
import { useControl } from "./useControl.ts";

/** Told when this page saves the chat's mode, so the top bar's chip and the box read the same mode. */
const MODE_SAVED = "zenarch:chat-mode";

export function useChatMode(): [Mode | undefined, (m: Mode | undefined) => Promise<ModeResult | undefined>] {
  const { control, onAnswer } = useControl();
  const god = control?.godmode;
  const [mode, setModeState] = useState<Mode | undefined>(() => readChoice().mode);
  const seen = useRef<boolean | undefined>(undefined);
  const keep = (m: Mode | undefined): void => { setModeState(m); saveMode(m); window.dispatchEvent(new Event(MODE_SAVED)); };
  useEffect(() => {
    const read = (): void => setModeState(readChoice().mode);
    window.addEventListener(MODE_SAVED, read);
    return () => window.removeEventListener(MODE_SAVED, read);
  }, []);
  useEffect(() => {
    const before = seen.current;
    seen.current = god;
    setModeState((m) => {
      const next = modeAfterGodmode(m, before, god);
      if (next !== m) saveMode(next);
      return next;
    });
  }, [god]);
  /** Undefined when the server was not asked (godmode already as it must be). */
  const setMode = async (m: Mode | undefined): Promise<ModeResult | undefined> => {
    const prev = mode;
    const want = godmodeAfterPick(prev, m, god);
    keep(m);
    if (want === undefined) return undefined;
    const r = await setGodmode(want);
    if (r.ok) onAnswer({ godmode: r.godmode });
    else keep(prev); // not changed (stopped, or the server said no): the chat stays as the top bar says
    return r;
  };
  return [mode, setMode];
}
