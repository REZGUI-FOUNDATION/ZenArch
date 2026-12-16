// When the Agents and Sessions tabs read their extra parts again (P6-120): the register, the bots, the file locks. On a
// wide screen with every report; on a phone at most once in PHONE_PACE_MS, or a busy PC would cost it a request per event.
import { useEffect, useRef, useState } from "react";
import { paceWait, PHONE_PACE_MS } from "../lib/offered.ts";
import { usePhone } from "./usePhone.ts";

/** The report's `version`; on a phone it changes slowly, and the newest one always arrives in the end. */
export function usePace(version: string): string {
  const phone = usePhone();
  const [shown, setShown] = useState(version);
  const last = useRef(Date.now());
  useEffect(() => {
    if (!phone || version === shown) return;
    const timer = setTimeout(() => { last.current = Date.now(); setShown(version); }, paceWait(last.current, Date.now(), PHONE_PACE_MS));
    return () => clearTimeout(timer);
  }, [phone, version, shown]);
  return phone ? shown : version;
}
