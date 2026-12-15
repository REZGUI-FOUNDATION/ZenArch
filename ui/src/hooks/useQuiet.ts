// The quiet hours saved on the server (P2-092), read once; Settings hands back a saved change.
import { useEffect, useState } from "react";
import { fetchQuiet, QUIET_OFF } from "../lib/quiet.ts";
import type { Quiet } from "../lib/quiet.ts";

export function useQuiet(): [Quiet, (q: Quiet) => void] {
  const [quiet, setQuiet] = useState<Quiet>(QUIET_OFF);
  useEffect(() => { void fetchQuiet().then((q) => { if (q !== undefined) setQuiet(q); }); }, []);
  return [quiet, setQuiet];
}
