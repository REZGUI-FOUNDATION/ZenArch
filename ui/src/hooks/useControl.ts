// The stop state and the mode for the stop button and the mode switch, wherever they sit (P6-123). One source: the live
// stream, read by useLive. Neither of them asks the server by itself.
import { createContext, useContext } from "react";
import type { Control } from "../lib/control.ts";

export interface ControlSource {
  /** Undefined only in the first moment of the page. */
  control: Control | undefined;
  /** The first connection of the page is still opening: say "loading", not "not known". */
  firstLoad?: boolean;
  /** The server's own answer to a button of this page: shown at once, before the stream repeats it. */
  onAnswer(answer: Control): void;
}

export const ControlContext = createContext<ControlSource>({ control: undefined, onAnswer: () => undefined });
export const useControl = (): ControlSource => useContext(ControlContext);
