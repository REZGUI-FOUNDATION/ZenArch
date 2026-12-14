// Who answers (P1-034), like the model menu of the reference chat: a button under the box opens a menu with
// the Claude session and every model of the local gateway; one click switches. The model list is read
// from the gateway when the menu opens, never stored.
import { Check, ChevronDown, Layers, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { ASSISTANT_SAVED, saveAssistant, testConnection } from "../lib/assistant.ts";
import type { T } from "../lib/i18n.ts";
import type { Assistant } from "../lib/prefs.ts";
import { Dialog } from "./Dialog.tsx";
import { LocalModelCard } from "./LocalModelCard.tsx";

interface Props { t: T; target: "claude" | "local"; localEnabled: boolean; model: string; onAssistant: (a: Assistant) => void }

const ITEM = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm";

export function ModelPicker({ t, target, localEnabled, model, onAssistant }: Props) {
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<"new" | "edit">();
  const [models, setModels] = useState<string[] | "loading" | { error: string }>("loading");
  useEffect(() => {
    if (!open || !localEnabled) return;
    let alive = true;
    setModels("loading");
    void testConnection({}).then((r) => { if (alive) setModels(r.ok ? r.models : { error: r.error }); });
    return () => { alive = false; };
  }, [open, localEnabled]);
  // Set up from the menu: once the saved settings turn the model on, it answers.
  useEffect(() => { if (setup === "new" && localEnabled) { onAssistant("local"); setSetup(undefined); } }, [setup, localEnabled, onAssistant]);

  const pickLocal = async (m: string): Promise<void> => {
    setOpen(false);
    if (m !== model) {
      const r = await saveAssistant({ model: m });
      if (r.ok) window.dispatchEvent(new Event(ASSISTANT_SAVED));
    }
    onAssistant("local");
  };
  const mark = (on: boolean) => <Check size={14} aria-hidden className={on ? "" : "invisible"} />;
  const label = target === "local" ? model : t("chat.claude");
  const list = localEnabled && Array.isArray(models) && models.length > 0 ? models : localEnabled && model !== "" ? [model] : [];

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title={t("footer.model")}
        className="inline-flex min-h-8 max-w-60 items-center gap-1 rounded-md px-1.5 text-xs text-ink hover:bg-ink/5 focus-visible:outline-2">
        <bdi className="truncate">{label}</bdi><ChevronDown size={12} aria-hidden className="text-stone" />
      </button>
      {open && (
        <div role="menu" aria-label={t("footer.model")} className="absolute bottom-full end-0 z-40 mb-2 max-h-80 w-72 overflow-y-auto rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          <p className="px-2 pt-1 pb-0.5 text-[11px] text-stone">{t("picker.claude")}</p>
          <button type="button" role="menuitemradio" aria-checked={target === "claude"} autoFocus={target === "claude"}
            onClick={() => { setOpen(false); onAssistant("claude-channels"); }} className={`${ITEM} hover:bg-ink/5`}>
            {mark(target === "claude")}<span className="flex-1">{t("picker.session")}</span>
          </button>
          <p className="px-2 pt-2 pb-0.5 text-[11px] text-stone">{t("picker.local")}</p>
          {list.map((m) => (
            <button key={m} type="button" role="menuitemradio" aria-checked={target === "local" && m === model} autoFocus={target === "local" && m === model}
              onClick={() => void pickLocal(m)} className={`${ITEM} hover:bg-ink/5`}>
              {mark(target === "local" && m === model)}<bdi className="flex-1 truncate">{m}</bdi>
            </button>
          ))}
          {localEnabled && models === "loading" && <p role="status" className="px-2 py-1 text-xs text-stone">{t("picker.loading")}</p>}
          {localEnabled && typeof models === "object" && !Array.isArray(models) && <p role="alert" className="px-2 py-1 text-xs text-torii">{t("chat.failed", { why: models.error })}</p>}
          <button type="button" role="menuitem" onClick={() => { setOpen(false); setSetup(localEnabled ? "edit" : "new"); }} className={`${ITEM} text-stone hover:bg-ink/5 hover:text-ink`}>
            <Plus size={14} aria-hidden /><span className="flex-1">{t(localEnabled ? "picker.edit" : "chat.setupLocal")}</span>
          </button>
          <div role="menuitem" aria-disabled="true" className={`${ITEM} cursor-not-allowed text-stone/60`}>
            <Layers size={14} aria-hidden /><span className="flex-1">{t("picker.more")}</span><span className="text-[10px]">{t("soon.soon")}</span>
          </div>
        </div>
      )}
      {setup !== undefined && <Dialog title={t("chat.setupLocal")} closeLabel={t("chat.close")} onClose={() => setSetup(undefined)}><LocalModelCard t={t} /></Dialog>}
    </div>
  );
}
