// The "Model" menu under the box (P1-034, P1-040), like the model menu of the reference chat: a first list of
// sources (Claude, then each saved local gateway, P1-097), a second list of their models, and for Claude a third
// list of effort levels. A gateway's models are read when its list opens, never stored; one click on a model of
// another gateway makes that gateway active with it. Claude's choice applies to new chats.
import { Check, ChevronDown, ChevronLeft, ChevronRight, Layers, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ASSISTANT_SAVED, getAssistant, testConnection, useGateway } from "../lib/assistant.ts";
import type { SavedGateway } from "../lib/assistant.ts";
import { CLAUDE_MODELS, EFFORTS, modelName, readChoice, saveChoice } from "../lib/claude-choice.ts";
import type { ClaudeChoice } from "../lib/claude-choice.ts";
import type { T } from "../lib/i18n.ts";
import type { Assistant } from "../lib/prefs.ts";
import { modelLabel } from "../lib/model-menu.ts";
import type { Route } from "../lib/model-menu.ts";
import { Dialog } from "./Dialog.tsx";
import { LocalModels } from "./LocalModels.tsx";
import { LocalModelCard } from "./LocalModelCard.tsx";
import { Reading } from "./WaitingMark.tsx";

/** Window event that opens the menu on the active gateway (the "choose another" button of an error). */
export const MODEL_MENU = "zenarch:model-menu";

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
  const trigger = useRef<HTMLButtonElement>(null);
  /** "claude", a saved gateway id, or "local" when no gateway is saved yet. */
  const [sub, setSub] = useState<string>();
  const [gateways, setGateways] = useState<{ list: SavedGateway[]; active?: string }>({ list: [] });
  const [effortOpen, setEffortOpen] = useState(false);
  const [choice, setChoice] = useState<ClaudeChoice>(readChoice);
  const [setup, setSetup] = useState<"new" | "edit">();
  const [models, setModels] = useState<{ list: string[]; routes: Route[] } | "loading" | { error: string }>("loading");
  const [known, setKnown] = useState<Route[]>([]);
  useEffect(() => {
    let alive = true;
    const read = () => void getAssistant().then((r) => { if (alive && r.ok) setGateways({ list: r.value.gateways, ...(r.value.active !== undefined ? { active: r.value.active } : {}) }); });
    if (open) read();
    window.addEventListener(ASSISTANT_SAVED, read);
    return () => { alive = false; window.removeEventListener(ASSISTANT_SAVED, read); };
  }, [open]);
  useEffect(() => {
    if (sub === undefined || sub === "claude" || sub === "local" || !localEnabled) return;
    let alive = true;
    setModels("loading");
    void testConnection({ id: sub }).then((r) => { if (!alive) return; setModels(r.ok ? { list: r.models, routes: r.routes } : { error: r.error }); if (r.ok) setKnown(r.routes); });
    return () => { alive = false; };
  }, [sub, localEnabled]);
  useEffect(() => {
    const show = (): void => { setOpen(true); if (gateways.active !== undefined) setSub(gateways.active); };
    window.addEventListener(MODEL_MENU, show);
    return () => window.removeEventListener(MODEL_MENU, show);
  }, [gateways.active]);
  useEffect(() => { if (setup === "new" && localEnabled) { onAssistant("local"); setSetup(undefined); } }, [setup, localEnabled, onAssistant]);

  const close = (): void => { setOpen(false); setSub(undefined); setEffortOpen(false); };
  const pickClaude = (next: ClaudeChoice): void => { setChoice(next); saveChoice(next); onAssistant("claude-channels"); close(); };
  const pickLocal = async (id: string, m: string): Promise<void> => {
    close();
    if (m !== model || id !== gateways.active) {
      const r = await useGateway(id, m);
      if (r.ok) window.dispatchEvent(new Event(ASSISTANT_SAVED));
    }
    onAssistant("local");
  };
  const claudeName = choice.model === undefined ? t("picker.default") : modelName(choice.model);
  const effortName = choice.effort === undefined ? undefined : t(`effort.${choice.effort}`);
  const labelOf = (): string => { const l = modelLabel(model, known); return "key" in l ? t(l.key) : l.text; };
  const name = target === "local" ? labelOf() : effortName === undefined ? claudeName : `${claudeName} · ${effortName}`;
  const isActive = (id: string): boolean => id === gateways.active;
  
  const sourceTick = (id: string): boolean => (id === "claude" ? target === "claude" : target === "local" && (id === "local" || isActive(id)));
  const source = (id: string, label: string, now: string) => (
    <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub === id} onMouseEnter={() => { setSub(id); setEffortOpen(false); }}
      onClick={() => { setSub(sub === id ? undefined : id); setEffortOpen(false); }} className={`${ITEM} ${sub === id ? "bg-ink/5" : ""}`}>
      <Tick on={sourceTick(id)} /><bdi className="flex-1 truncate">{label}</bdi><bdi className="max-w-24 truncate text-xs text-stone">{now}</bdi><Arrow />
    </button>
  );

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close(); }}
      onKeyDown={(e) => { if (e.key !== "Escape" || !open) return; e.stopPropagation(); if (effortOpen) setEffortOpen(false); else if (sub) { setSub(undefined); trigger.current?.focus(); } else close(); }}>
      <button ref={trigger} type="button" onClick={() => (open ? close() : setOpen(true))} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex min-h-8 max-w-72 items-center gap-1.5 rounded-md px-1.5 text-xs hover:bg-ink/5 focus-visible:outline-2">
        <span className="text-stone">{t("picker.model")}</span><bdi className="truncate text-ink">{name}</bdi><ChevronDown size={12} aria-hidden className="text-stone" />
      </button>
      {open && (
        <div role="menu" aria-label={t("picker.model")} className={`${PANEL} bottom-full end-0 mb-2 w-60`}>
          {source("claude", t("picker.claude"), claudeName)}
          {gateways.list.length === 0 ? source("local", t("picker.local"), localEnabled ? model : t("picker.notSet"))
            : gateways.list.map((g) => <div key={g.id}>{source(g.id, g.name, !localEnabled ? t("picker.notSet") : isActive(g.id) ? (() => { const l = modelLabel(model, known); return "key" in l ? t(l.key) : l.text; })() : "")}</div>)}
          <button type="button" role="menuitem" onClick={() => { close(); setSetup(localEnabled ? "edit" : "new"); }} className={`${ITEM} text-stone hover:text-ink`}>
            <Layers size={14} aria-hidden /><span className="flex-1">{t("picker.more")}</span>
          </button>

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

          {sub !== undefined && sub !== "claude" && (
            <div role="menu" aria-label={gateways.list.find((g) => g.id === sub)?.name ?? t("picker.local")} className={`${SIDE} max-h-[min(26rem,75dvh)] w-72 overflow-y-auto`}>
              <Head>{t("picker.model")}</Head>
              {localEnabled && typeof models === "object" && "list" in models && <LocalModels t={t} models={models.list} routes={models.routes} model={isActive(sub) ? model : ""} onPick={(m) => void pickLocal(sub, m)} />}
              {localEnabled && models === "loading" && <Reading t={t} label={t("picker.loading")} className="px-2 py-1" />}
              {localEnabled && typeof models === "object" && "error" in models && <p role="alert" className="px-2 py-1 text-xs text-torii">{t("chat.failed", { why: models.error })}</p>}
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
