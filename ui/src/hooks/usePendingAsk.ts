// The permission requests of the headless Claude reply that runs now (P6-163), from the live `decisions` list the Needs you
// page reads too: the ones that came after the reply started. The chat shows their cards inline at the waiting spot, so the
// person answers without leaving. One headless run at a time (claude-run.ts), so the time is the link to this chat.
import { useEffect, useState } from "react";
import { asksSince } from "../lib/decisions.ts";
import type { Decision } from "../lib/decisions.ts";

/** `running`: a headless reply runs. Empty when none runs. */
export function usePendingAsk(running: boolean, pending: readonly Decision[] | undefined): Decision[] {
  const [since, setSince] = useState<number>();
  useEffect(() => { setSince(running ? Date.now() : undefined); }, [running]);
  return running && since !== undefined ? asksSince(pending ?? [], since) : [];
}
