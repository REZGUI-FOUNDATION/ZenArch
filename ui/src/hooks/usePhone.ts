// True while the window is as narrow as a phone (P6-005). It follows a resize or a turn of the phone.
import { useSyncExternalStore } from "react";
import { PHONE_QUERY } from "../lib/places.ts";

const query = () => matchMedia(PHONE_QUERY);

function watch(change: () => void): () => void {
  const q = query();
  q.addEventListener("change", change);
  return () => q.removeEventListener("change", change);
}

export const usePhone = (): boolean => useSyncExternalStore(watch, () => query().matches);
