// The command bar (#88, #115, #142): talk to the selected session when it has a live ZenArch channel.
// Other sessions stay read only and the bar says why. Messages are shown as plain text, never as HTML.
import { useEffect, useState } from "react";
import type { Chat } from "../hooks/useChat.ts";
import type { LocalChat } from "../hooks/useLocalChat.ts";
import { CHAT_MAX, sendChat } from "../lib/chat.ts";
import { draftKey, getDraft, isWaiting, setDraft } from "../lib/composer.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { ChatHeader } from "./ChatHeader.tsx";
import { ChatLog } from "./ChatLog.tsx";
import type { Failed } from "./ChatLog.tsx";
import { Composer } from "./Composer.tsx";

interface Props { t: T; lang: Lang; session?: string; name?: string; chat: Chat; local: LocalChat }

export function CommandBar({ t, lang, session, name, chat, local }: Props) {
  const [picked, setPicked] = useState<"claude" | "local">("claude");
  const isLocal = local.enabled && picked === "local";
  const capable = isLocal || (session !== undefined && chat.live.has(session));
  const messages = isLocal ? local.messages : chat.messages;
  const key = draftKey(isLocal ? "local" : { session: session ?? "" });
  const [text, setText] = useState(() => getDraft(key));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<(Failed & { key: string }) | undefined>();
  useEffect(() => { setText(getDraft(key)); setError(undefined); }, [key]);
  const edit = (v: string): void => { setText(v); setDraft(key, v); };
  const sender = isLocal ? t("local.name", { model: local.model }) : t("chat.claude");

  /** Send `body`; on failure it stays visible in a failed bubble with Retry and Edit. */
  const submit = async (body: string): Promise<void> => {
    if (!capable || busy || body === "" || body.length > CHAT_MAX) return;
    setBusy(true);
    setError(undefined);
    setFailed(undefined);
    let sent: boolean;
    if (isLocal) sent = await local.send(body);
    else {
      const r = await sendChat(session ?? "", body);
      sent = r.ok;
      if (r.ok) { chat.append(r.message); chat.refresh(); }
      else setError(r.why === undefined ? t("chat.offline") : t("chat.failed", { why: r.why }));
    }
    setBusy(false);
    if (sent) { if (text.trim() === body) edit(""); }
    else { setFailed({ text: body, key }); if (text.trim() === body) edit(""); }
  };
  const here = failed !== undefined && failed.key === key ? failed : undefined;
  const reason = isLocal ? "" : session === undefined ? t("cmdbar.pick") : capable ? "" : t("cmdbar.readOnly");
  const title = isLocal ? sender : name ?? "";
  const waiting = !isLocal && isWaiting(messages, Date.now());

  return (
    <div className="sticky bottom-0 z-30 bg-gradient-to-t from-paper from-60% to-transparent pt-4 pb-3">
      {local.enabled && (
        <div role="group" aria-label={t("local.target")} className="mb-2 inline-flex rounded-md border border-strong p-0.5 text-xs">
          {(["claude", "local"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={picked === v} onClick={() => { setPicked(v); setError(undefined); }}
              className={`min-h-10 rounded px-3 outline-offset-2 focus-visible:outline-2 ${picked === v ? "bg-ink text-paper" : "text-stone hover:text-ink"}`}>{t(v === "claude" ? "local.claude" : "local.local")}</button>
          ))}
        </div>
      )}
      {capable && (
        <section aria-label={t("chat.title", { name: title })} className="mb-2 rounded-xl border border-hairline bg-raised">
          <ChatHeader t={t} title={title} {...(!isLocal && session !== undefined ? { session } : {})} cwd={isLocal ? null : chat.cwd} />
          <ChatLog t={t} lang={lang} scope={key} messages={messages} senderOut={sender} waiting={waiting} streaming={isLocal ? local.streaming : undefined}
            failed={here} onRetry={() => void submit(here?.text ?? "")} onEdit={() => { if (here) { edit(here.text); setFailed(undefined); } }} />
        </section>
      )}
      <Composer t={t} value={text} onChange={edit} onSend={() => submit(text.trim())} capable={capable} busy={busy}
        label={capable ? t("cmdbar.chatWith", { name: title }) : t("cmdbar.placeholder")} describedBy="cmdbar-note" />
      {!capable && <p id="cmdbar-note" className="mt-1 px-1 text-xs text-stone">{reason}</p>}
      {error !== undefined && <p role="alert" className="mt-1 px-1 text-xs text-torii">{error}</p>}
      {isLocal && local.error !== undefined && <p role="alert" className="mt-1 px-1 text-xs text-torii">{local.error === "offline" ? t("chat.offline") : t("chat.failed", { why: local.error })}</p>}
    </div>
  );
}
