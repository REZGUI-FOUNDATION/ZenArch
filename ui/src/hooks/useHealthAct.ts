// One answer of the human on the Health page at a time (P6-109): which button works now, and why the last one failed.
// The health in the server's answer is shown at once; the live stream brings every later change.
import { useState } from "react";
import { postHealth } from "../lib/health.ts";
import type { Done, Health } from "../lib/health.ts";

export interface Act {
  /** The button that works now. */
  busy: string | undefined;
  /** The button that failed last, with the server's reason ("" when it did not answer). */
  failed: { at: string; why: string } | undefined;
  run(at: string, path: string, body: object): Promise<Done>;
}

export function useHealthAct(onHealth: (h: Health) => void): Act {
  const [busy, setBusy] = useState<string>();
  const [failed, setFailed] = useState<Act["failed"]>();
  return {
    busy,
    failed,
    async run(at, path, body) {
      setBusy(at);
      setFailed(undefined);
      const [r] = await Promise.all([postHealth(path, body), new Promise((seen) => setTimeout(seen, 400))]); // a fast answer still shows that the click was taken
      setBusy(undefined);
      if (r.health !== undefined) onHealth(r.health);
      if (!r.ok) setFailed({ at, why: r.why });
      return r;
    },
  };
}
