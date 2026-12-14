// The tools row above the conversation (#162): the "Chats" picker and
// "New chat" (who answers is picked under the box, P1-034). Local target: threads. Claude target: live chat-ready sessions, and New chat opens the launch dialog.
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { Threads } from "../hooks/useThreads.ts";
import type { T } from "../lib/i18n.ts";
import { newThreadId, sessionName } from "../lib/newchat.ts";
import type { Assistant } from "../lib/prefs.ts";
import { ChatPicker } from "./ChatPicker.tsx";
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
  threads: Threads;
  noticeSeen: boolean;
  onNoticeSeen: () => void;
}

export function ChatTools({ t, target, localEnabled, onAssistant, session, live, names, onSession, threads, noticeSeen, onNoticeSeen }: Props) {
  const [dialog, setDialog] = useState<"new" | "setup">();
  const isLocal = target === "local";
  // Setting up from the dialog: as soon as the saved settings turn the model on, make it the assistant.
  useEffect(() => {
    if (dialog === "setup" && localEnabled) { onAssistant("local"); setDialog(undefined); }
  }, [dialog, localEnabled, onAssistant]);
  const choices = isLocal
    ? threads.list.map((x) => ({ id: x.id, label: x.title === "" ? t("chat.newThread") : x.title }))
    : [...live].map((id) => ({ id, label: sessionName(id, names, null) ?? `${t("chat.newSession")} ${id.slice(0, 6)}` }));
  const newChat = () => {
    if (isLocal) threads.select(newThreadId());
    else setDialog("new");
  };
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      <ChatPicker t={t} value={isLocal ? threads.thread : session} choices={choices} onPick={isLocal ? threads.select : onSession}
        {...(isLocal ? { onOpen: threads.refresh } : {})} />
      <button type="button" onClick={newChat} className="flex min-h-10 items-center gap-1.5 rounded-md border border-strong px-3 text-sm hover:border-ink">
        <Plus size={16} aria-hidden />{t("chat.new")}
      </button>
      {isLocal && !localEnabled && <button type="button" onClick={() => setDialog("setup")} className="min-h-10 text-sm underline">{t("chat.setupLocal")}</button>}
      {dialog === "new" && <NewChatDialog t={t} noticeSeen={noticeSeen} onNoticeSeen={onNoticeSeen} onClose={() => setDialog(undefined)}
        onReady={(id) => { onSession(id); setDialog(undefined); }} />}
      {dialog === "setup" && <Dialog title={t("chat.setupLocal")} closeLabel={t("chat.close")} onClose={() => setDialog(undefined)}><LocalModelCard t={t} /></Dialog>}
    </div>
  );
}
