// The inbox data (P6-045), read once for the list and for the count in the phone's bar (P6-005). It reads every 15
// seconds, and sooner when the report changes, but never twice within 10 seconds: a paired phone has 60 requests a minute.
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchArrived } from "../lib/arrived.ts";
import type { Arrived } from "../lib/arrived.ts";

const POLL_MS = 15_000;
const GAP_MS = 10_000;

export interface ArrivedState { data: Arrived | undefined; failed: boolean; load: () => Promise<void> }

export function useArrived(version: string, on: boolean): ArrivedState {
  const [data, setData] = useState<Arrived>();
  const [failed, setFailed] = useState(false);
  const last = useRef(0);
  const load = useCallback(async () => {
    last.current = Date.now();
    const a = await fetchArrived();
    if (a) setData(a);
    setFailed(a === undefined);
  }, []);
  useEffect(() => {
    if (!on) return;
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load, on]);
  useEffect(() => {
    if (on && Date.now() - last.current >= GAP_MS) void load();
  }, [load, on, version]);
  return { data, failed, load };
}
