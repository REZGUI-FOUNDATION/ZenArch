// The status pill of the top bar (P6-134): who answers now ("OmniRoute, connected") or "Connect a model". One click opens the
// connect screen. It reads the saved settings when it opens and again when they are saved; it never calls a gateway.
import { useEffect, useState } from "react";
import { ASSISTANT_SAVED, getAssistant } from "../lib/assistant.ts";
import { openConnect } from "../lib/connect-call.ts";
import { pillOf } from "../lib/connect-pill.ts";
import type { PillInput } from "../lib/connect-pill.ts";
import type { T } from "../lib/i18n.ts";
import type { Assistant } from "../lib/prefs.ts";

const DOT = { ready: "bg-moss", key: "bg-ochre", bad: "bg-torii", off: "bg-transparent ring-[1.5px] ring-strong ring-inset" } as const;

export function ModelPill({ t, assistant }: { t: T; assistant: Assistant | undefined }) {
  const [saved, setSaved] = useState<Pick<PillInput, "enabled" | "name">>({ enabled: false, name: "" });
  useEffect(() => {
    let alive = true;
    const read = (): void => void getAssistant().then((r) => {
      if (!alive || !r.ok) return;
      const g = r.value.gateways.find((x) => x.id === r.value.active);
      setSaved({ enabled: r.value.local.enabled, name: g?.name ?? "" });
    });
    read();
    window.addEventListener(ASSISTANT_SAVED, read);
    return () => { alive = false; window.removeEventListener(ASSISTANT_SAVED, read); };
  }, []);
  const p = pillOf({ assistant, ...saved });
  return (
    <button type="button" onClick={openConnect} aria-label={`${t("cs.pill.label")}: ${t(p.key, { name: p.name })}`} title={t("cs.pill.label")}
      className="flex items-center gap-2 rounded-full border border-hairline bg-raised px-3 py-1.5 text-sm transition-transform active:scale-[0.97]">
      <span aria-hidden className={`size-[9px] flex-none rounded-full ${DOT[p.dot]}`} />{t(p.key, { name: p.name })}
    </button>
  );
}
