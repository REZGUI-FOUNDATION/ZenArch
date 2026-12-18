// True while the window is narrower than the width from which the page makes room for the chat panel (P6-163). Below it the
// panel would cover the page, so it opens as a drawer over a dimmed page instead. It follows a resize.
import { useSyncExternalStore } from "react";
import { SIDE_MIN_WIDTH } from "../lib/chat-size.ts";

const query = () => matchMedia(`(width < ${SIDE_MIN_WIDTH}px)`);

function watch(change: () => void): () => void {
  const q = query();
  q.addEventListener("change", change);
  return () => q.removeEventListener("change", change);
}

export const useNarrow = (): boolean => useSyncExternalStore(watch, () => query().matches);
