// The update state from GET /api/update, read once on load and after each change (no polling).
import { useCallback, useEffect, useState } from "react";
import { parseUpdate } from "../lib/update.ts";
import type { UpdateInfo } from "../lib/update.ts";

export function useUpdate(): [UpdateInfo | undefined, () => void] {
  const [info, setInfo] = useState<UpdateInfo>();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/update", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.text() : undefined))
      .then((text) => {
        const parsed = text === undefined ? undefined : parseUpdate(text);
        if (alive && parsed) setInfo(parsed);
      })
      // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer; no news of an update is not a fault of the page
      .catch(() => undefined);
    return () => { alive = false; };
  }, [tick]);
  return [info, useCallback(() => setTick((n) => n + 1), [])];
}
