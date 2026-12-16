// A Retry button for one connection (P6-109): `asked` stays true for at least half a second, as for the live stream
// (lib/reconnect.ts), or a fast answer looks like a dead button.
import { useCallback, useEffect, useRef, useState } from "react";

const SEEN_MS = 500;

export function useRetry(run: () => unknown): [asked: boolean, retry: () => void] {
  const [asked, setAsked] = useState(false);
  const live = useRef(true);
  const now = useRef(run);
  useEffect(() => { now.current = run; });
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const retry = useCallback(() => {
    setAsked(true);
    const seen = new Promise((r) => setTimeout(r, SEEN_MS));
    void Promise.allSettled([Promise.resolve().then(() => now.current()), seen]).then(() => { if (live.current) setAsked(false); });
  }, []);
  return [asked, retry];
}
