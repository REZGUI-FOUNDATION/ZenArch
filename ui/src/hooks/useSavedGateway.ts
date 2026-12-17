// The saved settings of the local model, read when a part opens and again when they are saved (P6-134, P6-136): which gateway is
// active, its name, and whether the local model is on. It never calls a gateway.
import { useEffect, useState } from "react";
import { ASSISTANT_SAVED, getAssistant } from "../lib/assistant.ts";
import type { SavedGateway } from "../lib/assistant.ts";
import type { WatchView } from "../lib/gateway-view.ts";

export interface Saved { enabled: boolean; name: string; active: string | undefined; gateways: SavedGateway[]; watch: WatchView | undefined }

export function useSavedGateway(): Saved {
  const [saved, setSaved] = useState<Saved>({ enabled: false, name: "", active: undefined, gateways: [], watch: undefined });
  useEffect(() => {
    let alive = true;
    const read = (): void => void getAssistant().then((r) => {
      if (!alive || !r.ok) return;
      const g = r.value.gateways.find((x) => x.id === r.value.active);
      setSaved({ enabled: r.value.local.enabled, name: g?.name ?? "", active: r.value.active, gateways: r.value.gateways, watch: r.value.gatewayWatch });
    });
    read();
    window.addEventListener(ASSISTANT_SAVED, read);
    return () => { alive = false; window.removeEventListener(ASSISTANT_SAVED, read); };
  }, []);
  return saved;
}
