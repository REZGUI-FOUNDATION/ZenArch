// The status pill of the top bar (P6-134): who answers now ("OmniRoute, connected") or "Connect a model". One click opens the
// connect screen. It reads the saved settings when it opens and again when they are saved; it never calls a gateway.
import { useClaudeReady } from "../hooks/useClaudeReady.ts";
import { useSavedGateway } from "../hooks/useSavedGateway.ts";
import type { WatchView } from "../lib/gateway-view.ts";
import { openConnect } from "../lib/connect-call.ts";
import { pillOf } from "../lib/connect-pill.ts";
import type { T } from "../lib/i18n.ts";
import type { Assistant } from "../lib/prefs.ts";

const DOT = { ready: "bg-moss", key: "bg-ochre", bad: "bg-torii", off: "bg-transparent ring-[1.5px] ring-strong ring-inset" } as const;

export function ModelPill({ t, assistant, watch }: { t: T; assistant: Assistant | undefined; watch?: WatchView | undefined }) {
  const saved = useSavedGateway();
  const claudeReady = useClaudeReady(assistant === "claude-channels");
  // The live event is the newest word; before it comes, the watch that GET /api/assistant carried.
  const p = pillOf({ assistant, enabled: saved.enabled, name: saved.name, watch: (watch ?? saved.watch)?.watch, claudeReady });
  return (
    <button type="button" onClick={openConnect} aria-label={`${t("cs.pill.label")}: ${t(p.key, { name: p.name })}`} title={t("cs.pill.label")}
      className="flex items-center gap-2 rounded-full border border-hairline bg-raised px-3 py-1.5 text-sm transition-transform active:scale-[0.97]">
      <span aria-hidden className={`size-[9px] flex-none rounded-full ${DOT[p.dot]}`} />{t(p.key, { name: p.name })}
    </button>
  );
}
