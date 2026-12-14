// The "Model" menu under the box (P1-034, P1-040), like the model menu of the reference chat: a first list of
// sources (Claude, the local gateway), a second list of their models, and for Claude a third list of effort
// levels. The gateway's models are read when its list opens, never stored. Claude's choice applies to new chats.
import { Check, ChevronDown, ChevronLeft, ChevronRight, Layers, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ASSISTANT_SAVED, saveAssistant, testConnection } from "../lib/assistant.ts";
import { CLAUDE_MODELS, EFFORTS, modelName, readChoice, saveChoice } from "../lib/claude-choice.ts";
import type { ClaudeChoice } from "../lib/claude-choice.ts";
import type { T } from "../lib/i18n.ts";
import type { Assistant } from "../lib/prefs.ts";
import { Dialog } from "./Dialog.tsx";
import { LocalModelCard } from "./LocalModelCard.tsx";

interface Props { t: T; target: "claude" | "local"; localEnabled: boolean; model: string; onAssistant: (a: Assistant) => void }

const ITEM = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-ink/5 focus-visible:outline-2";
const PANEL = "absolute z-40 rounded-lg border border-hairline bg-overlay p-1 shadow-xl";
/** A list beside its parent, toward the middle of the screen. */
const SIDE = `${PANEL} bottom-0 end-full me-1 w-56`;
const Head = ({ children }: { children: ReactNode }) => <p className="px-2 pt-1 pb-0.5 text-[11px] text-stone">{children}</p>;
const Tick = ({ on }: { on: boolean }) => <Check size={14} aria-hidden className={on ? "shrink-0" : "invisible shrink-0"} />;
/** The choice without one field (exact optional types). */
const without = (c: ClaudeChoice, k: keyof ClaudeChoice): ClaudeChoice => { const n = { ...c }; delete n[k]; return n; };
const Arrow = () => <><ChevronRight size={14} aria-hidden className="text-stone rtl:hidden" /><ChevronLeft size={14} aria-hidden className="hidden text-stone rtl:block" /></>;

export function ModelPicker({ t, target, localEnabled, model, onAssistant }: Props) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<"claude" | "local">();
  const [effortOpen, setEffortOpen] = useState(false);
  const [choice, setChoice] = useState<ClaudeChoice>(readChoice);
  const [setup, setSetup] = useState<"new" | "edit">();
  const [models, setModels] = useState<string[] | "loading" | { error: string }>("loading");
  useEffect(() => {
    if (sub !== "local" || !localEnabled) return;
    let alive = true;
    setModels("loading");
    void testConnection({}).then((r) => { if (alive) setModels(r.ok ? r.models : { error: r.error }); });
    return () => { alive = false; };
  }, [sub, localEnabled]);
  useEffect(() => { if (setup === "new" && localEnabled) { onAssistant("local"); setSetup(undefined); } }, [setup, localEnabled, onAssistant]);

  const close = (): void => { setOpen(false); setSub(undefined); setEffortOpen(false); };
  const pickClaude = (next: ClaudeChoice): void => { setChoice(next); saveChoice(next); onAssistant("claude-channels"); close(); };
  const pickLocal = async (m: string): Promise<void> => {
    close();
    if (m !== model) {
      const r = await saveAssistant({ model: m });
      if (r.ok) window.dispatchEvent(new Event(ASSISTANT_SAVED));
    }
    onAssistant("local");
  };
  const claudeName = choice.model === undefined ? t("picker.default") : modelName(choice.model);
  const effortName = choice.effort === undefined ? undefined : t(`effort.${choice.effort}`);
  const name = target === "local" ? model : effortName === undefined ? claudeName : `${claudeName} · ${effortName}`;
  const list = localEnabled && Array.isArray(models) && models.length > 0 ? models : localEnabled && model !== "" ? [model] : [];
  const source = (id: "claude" | "local", label: string, now: string) => (
    <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub === id} onMouseEnter={() => { setSub(id); setEffortOpen(false); }}
      onClick={() => { setSub(sub === id ? undefined : id); setEffortOpen(false); }} className={`${ITEM} ${sub === id ? "bg-ink/5" : ""}`}>
      <Tick on={target === id} /><span className="flex-1">{label}</span><bdi className="max-w-24 truncate text-xs text-stone">{now}</bdi><Arrow />
    </button>
  );

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close(); }}
      onKeyDown={(e) => { if (e.key !== "Escape" || !open) return; e.stopPropagation(); if (effortOpen) setEffortOpen(false); else if (sub) setSub(undefined); else close(); }}>
      <button type="button" onClick={() => (open ? close() : setOpen(true))} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex min-h-8 max-w-72 items-center gap-1.5 rounded-md px-1.5 text-xs hover:bg-ink/5 focus-visible:outline-2">
        <span className="text-stone">{t("picker.model")}</span><bdi className="truncate text-ink">{name}</bdi><ChevronDown size={12} aria-hidden className="text-stone" />
      </button>
      {open && (
        <div role="menu" aria-label={t("picker.model")} className={`${PANEL} bottom-full end-0 mb-2 w-60`}>
          {source("claude", t("picker.claude"), claudeName)}
          {source("local", t("picker.local"), localEnabled ? model : t("picker.notSet"))}
          <div role="menuitem" aria-disabled="true" className={`${ITEM} cursor-not-allowed text-stone/60 hover:bg-transparent`}>
            <Layers size={14} aria-hidden /><span className="flex-1">{t("picker.more")}</span><span className="text-[10px]">{t("soon.soon")}</span>
          </div>

          {sub === "claude" && (
            <div role="menu" aria-label={t("picker.claude")} className={SIDE}>
              <Head>{t("picker.model")}</Head>
              <button type="button" role="menuitemradio" aria-checked={choice.model === undefined} onClick={() => pickClaude(without(choice, "model"))} className={ITEM}>
                <Tick on={choice.model === undefined} /><span className="flex-1">{t("picker.default")}</span>
              </button>
              {CLAUDE_MODELS.map((m) => (
                <button key={m} type="button" role="menuitemradio" aria-checked={choice.model === m} onClick={() => pickClaude({ ...choice, model: m })} className={ITEM}>
                  <Tick on={choice.model === m} /><span className="flex-1">{modelName(m)}</span>
                </button>
              ))}
              <div className="my-1 border-t border-hairline" />
              <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={effortOpen} onMouseEnter={() => setEffortOpen(true)} onClick={() => setEffortOpen((o) => !o)} className={ITEM}>
                <span className="w-3.5" /><span className="flex-1">{t("picker.effort")}</span><span className="text-xs text-stone">{effortName ?? t("picker.default")}</span><Arrow />
              </button>
              <p className="px-2 pt-1 pb-1 text-[11px] text-stone">{t("picker.newChats")}</p>
              {effortOpen && (
                <div role="menu" aria-label={t("picker.effort")} className={`${SIDE} max-h-80 overflow-y-auto`}>
                  <Head>{t("picker.effort")}</Head>
                  {[undefined, ...EFFORTS].map((e) => (
                    <button key={e ?? "default"} type="button" role="menuitemradio" aria-checked={choice.effort === e} onClick={() => pickClaude(e === undefined ? without(choice, "effort") : { ...choice, effort: e })} className={ITEM}>
                      <Tick on={choice.effort === e} /><span className="flex-1">{e === undefined ? t("picker.default") : t(`effort.${e}`)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {sub === "local" && (
            <div role="menu" aria-label={t("picker.local")} className={`${SIDE} max-h-80 overflow-y-auto`}>
              <Head>{t("picker.model")}</Head>
              {list.map((m) => (
                <button key={m} type="button" role="menuitemradio" aria-checked={target === "local" && m === model} onClick={() => void pickLocal(m)} className={ITEM}>
                  <Tick on={target === "local" && m === model} /><bdi className="flex-1 truncate">{m}</bdi>
                </button>
              ))}
              {localEnabled && models === "loading" && <p role="status" className="px-2 py-1 text-xs text-stone">{t("picker.loading")}</p>}
              {localEnabled && typeof models === "object" && !Array.isArray(models) && <p role="alert" className="px-2 py-1 text-xs text-torii">{t("chat.failed", { why: models.error })}</p>}
              <button type="button" role="menuitem" onClick={() => { close(); setSetup(localEnabled ? "edit" : "new"); }} className={`${ITEM} text-stone hover:text-ink`}>
                <Plus size={14} aria-hidden /><span className="flex-1">{t(localEnabled ? "picker.edit" : "chat.setupLocal")}</span>
              </button>
            </div>
          )}
        </div>
      )}
      {setup !== undefined && <Dialog title={t("chat.setupLocal")} closeLabel={t("chat.close")} onClose={() => setSetup(undefined)}><LocalModelCard t={t} /></Dialog>}
    </div>
  );
}
