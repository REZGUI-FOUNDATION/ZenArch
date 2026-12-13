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
      .catch(() => undefined);
    return () => { alive = false; };
  }, [tick]);
  return [info, useCallback(() => setTick((n) => n + 1), [])];
}
