// The project menu under the box (#162, P1-041): the working folder, the chats and
// "New chat" (who answers is picked under the box, P1-034). Both targets list threads, and New chat starts a fresh one (P6-163):
// no terminal ever opens from it. Channel chats and their terminal launch sit under "Advanced", only while they are in use.
import { Box, Check, ChevronDown, Copy, FolderOpen, Plus, SquarePen } from "lucide-react";
import { openFolder } from "../lib/chat.ts";
import { projectName } from "../lib/composer.ts";
import { useEffect, useState } from "react";
import type { Threads } from "../hooks/useThreads.ts";
import type { T } from "../lib/i18n.ts";
import { newChatPlan, newThreadId, sessionName } from "../lib/newchat.ts";
import type { Assistant } from "../lib/prefs.ts";
import { Dialog } from "./Dialog.tsx";
import { LocalModelCard } from "./LocalModelCard.tsx";
import { NewChatDialog } from "./NewChatDialog.tsx";

interface Props {
  t: T;
  target: "claude" | "local";
  localEnabled: boolean;
  onAssistant: (a: Assistant) => void;
  /** The selected Claude session. */
  session: string | undefined;
  live: ReadonlySet<string>;
  /** Names from the situation report, by session id. */
  names: ReadonlyMap<string, string>;
  onSession: (id: string) => void;
  /** Leave the picked channel session, back to the default (headless) chat. */
  onLeaveSession: () => void;
  threads: Threads;
  noticeSeen: boolean;
  onNoticeSeen: () => void;
  /** The working folder of the selected Claude session. */
  cwd: string | null;
  /** Bumped by "New chat" in the + menu. */
  newChat: number;
}

export function ChatTools({ t, target, localEnabled, onAssistant, session, live, names, onSession, onLeaveSession, threads, noticeSeen, onNoticeSeen, cwd, newChat: asked }: Props) {
  const [dialog, setDialog] = useState<"new" | "setup">();
  const isLocal = target === "local";
  // Setting up from the dialog: as soon as the saved settings turn the model on, make it the assistant.
  useEffect(() => {
    if (dialog === "setup" && localEnabled) { onAssistant("local"); setDialog(undefined); }
  }, [dialog, localEnabled, onAssistant]);
  const plan = newChatPlan({ target, picked: session, liveChannels: live.size });
  const choices = threads.list.map((x) => ({ id: x.id, label: x.title === "" ? t("chat.newThread") : x.title }));
  const channels = plan.advancedLaunch ? [...live].map((id) => ({ id, label: sessionName(id, names, null) ?? `${t("chat.newSession")} ${id.slice(0, 6)}` })) : [];
  const newChat = () => {
    if (plan.leaveSession) onLeaveSession();
    threads.select(newThreadId());
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>("#chat-dock textarea")?.focus({ preventScroll: true }), 0);
  };
  useEffect(() => { if (asked > 0) newChat(); }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const project = projectName(cwd) ?? (isLocal ? t("picker.local") : t("chat.chats"));
  const current = isLocal || session === undefined ? threads.thread : session;
  const item = "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-ink/5 focus-visible:outline-2";
  const pick = (id: string): void => { setOpen(false); if (plan.leaveSession) onLeaveSession(); threads.select(id); };
  const pickChannel = (id: string): void => { setOpen(false); onSession(id); };
  return (
    <div className="flex items-center">
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} title={cwd ?? ""}
        onClick={() => { if (!open && isLocal) threads.refresh(); setOpen((o) => !o); setCopied(false); }}
        className="inline-flex min-h-8 max-w-60 items-center gap-1.5 rounded-md px-1.5 text-xs text-stone hover:bg-ink/5 hover:text-ink focus-visible:outline-2">
        <Box size={14} aria-hidden /><bdi className="truncate">{project}</bdi><ChevronDown size={12} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label={t("chat.chats")} className="absolute bottom-full start-0 z-40 mb-2 max-h-80 w-72 overflow-y-auto rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          <button type="button" role="menuitem" autoFocus onClick={() => { setOpen(false); newChat(); }} className={item}><Plus size={14} aria-hidden />{t("chat.new")}</button>
          <p className="px-2 pt-2 pb-0.5 text-[11px] text-stone">{t("chat.chats")}</p>
          {choices.length === 0 && <p className="px-2 py-1 text-xs text-stone">{t("chat.noChats")}</p>}
          {choices.map((c) => (
            <button key={c.id} type="button" role="menuitemradio" aria-checked={c.id === current} onClick={() => pick(c.id)} className={item}>
              <Check size={14} aria-hidden className={c.id === current ? "shrink-0" : "invisible shrink-0"} /><bdi className="flex-1 truncate">{c.label}</bdi>
            </button>
          ))}
          {plan.advancedLaunch && (
            <>
              <div className="my-1 border-t border-hairline" />
              <p className="px-2 pt-1 pb-0.5 text-[11px] text-stone">{t("chat.advanced")}</p>
              {channels.map((c) => (
                <button key={c.id} type="button" role="menuitemradio" aria-checked={c.id === session} onClick={() => pickChannel(c.id)} className={item}>
                  <Check size={14} aria-hidden className={c.id === session ? "shrink-0" : "invisible shrink-0"} /><bdi className="flex-1 truncate">{c.label}</bdi>
                </button>
              ))}
              <button type="button" role="menuitem" onClick={() => { setOpen(false); setDialog("new"); }} className={item}><Plus size={14} aria-hidden />{t("chat.newChannel")}</button>
            </>
          )}
          {cwd !== null && session !== undefined && !isLocal && (
            <>
              <div className="my-1 border-t border-hairline" />
              <p className="truncate px-2 pb-0.5 text-[11px] text-stone [direction:rtl] text-left" title={cwd}><bdi>{cwd}</bdi></p>
              <button type="button" role="menuitem" onClick={() => { setOpen(false); void openFolder(session); }} className={item}><FolderOpen size={14} aria-hidden />{t("chat.openFolder")}</button>
              <button type="button" role="menuitem" onClick={() => void navigator.clipboard.writeText(cwd).then(() => setCopied(true), () => undefined)} className={item}>
                <Copy size={14} aria-hidden />{t(copied ? "chat.copied" : "chat.copyPath")}
              </button>
            </>
          )}
          {isLocal && !localEnabled && <button type="button" role="menuitem" onClick={() => { setOpen(false); setDialog("setup"); }} className={item}>{t("chat.setupLocal")}</button>}
        </div>
      )}
    </div>
      <button type="button" onClick={newChat} aria-label={t("chat.new")} title={t("chat.new")}
        className="grid size-8 place-items-center rounded-md text-stone hover:bg-ink/5 hover:text-ink focus-visible:outline-2"><SquarePen size={14} aria-hidden /></button>
      {dialog === "new" && <NewChatDialog t={t} noticeSeen={noticeSeen} onNoticeSeen={onNoticeSeen} onClose={() => setDialog(undefined)}
        onReady={(id) => { onSession(id); setDialog(undefined); }} />}
      {dialog === "setup" && <Dialog title={t("chat.setupLocal")} closeLabel={t("chat.close")} onClose={() => setDialog(undefined)}><LocalModelCard t={t} /></Dialog>}
    </div>
  );
}
