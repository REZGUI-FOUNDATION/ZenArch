// The command bar (#88, #115): talk to the selected session when it has a live ZenArch channel.
// Other sessions stay read only and the bar says why. Messages are shown as plain text, never as HTML.
import { ArrowRight, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Chat } from "../hooks/useChat.ts";
import type { LocalChat } from "../hooks/useLocalChat.ts";
import { CHAT_MAX, CHAT_WARN, sendChat } from "../lib/chat.ts";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";

interface Props { t: T; lang: Lang; session?: string; name?: string; chat: Chat; local: LocalChat }

export function CommandBar({ t, lang, session, name, chat, local }: Props) {
  const [picked, setPicked] = useState<"claude" | "local">("claude");
  const isLocal = local.enabled && picked === "local";
  const capable = isLocal || (session !== undefined && chat.live.has(session));
  const messages = isLocal ? local.messages : chat.messages;
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLOListElement>(null);
  const label = name ?? "";
  useEffect(() => { setText(""); setError(undefined); }, [session]);
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length, session, isLocal, local.streaming]);

  const submit = async () => {
    const body = text.trim();
    if (!capable || busy || body === "" || body.length > CHAT_MAX) return;
    setBusy(true);
    setError(undefined);
    if (isLocal) {
      const sent = await local.send(body);
      setBusy(false);
      if (sent) setText("");
      return;
    }
    const r = await sendChat(session ?? "", text);
    setBusy(false);
    if (r.ok) {
      setText("");
      chat.append(r.message);
      chat.refresh();
    } else {
      setError(r.why === undefined ? t("chat.offline") : t("chat.failed", { why: r.why }));
    }
  };
  const reason = isLocal ? "" : session === undefined ? t("cmdbar.pick") : capable ? "" : t("cmdbar.readOnly");
  const show = text.length >= CHAT_WARN;
  const over = text.length > CHAT_MAX;

  return (
    <div className="sticky bottom-0 z-30 bg-gradient-to-t from-paper from-60% to-transparent pt-4 pb-3">
      {local.enabled && (
        <div role="group" aria-label={t("local.target")} className="mb-2 inline-flex rounded-md border border-strong p-0.5 text-xs">
          {(["claude", "local"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={picked === v} onClick={() => { setPicked(v); setError(undefined); }}
              className={`rounded px-2.5 py-1 ${picked === v ? "bg-ink text-paper" : "text-stone hover:text-ink"}`}>{t(v === "claude" ? "local.claude" : "local.local")}</button>
          ))}
        </div>
      )}
      {capable && (
        <section aria-label={t("chat.title", { name: isLocal ? t("local.name", { model: local.model }) : label })} className="mb-2 rounded-xl border border-hairline bg-raised">
          <ol ref={log} aria-live="polite" aria-relevant="additions" className="flex max-h-64 flex-col gap-2 overflow-y-auto px-4 py-3 text-sm">
            {messages.length === 0 && local.streaming === undefined && <li className="text-stone">{t("chat.empty")}</li>}
            {messages.map((m) => (
              <li key={m.id} className={m.dir === "in" ? "self-end text-end" : "self-start"}>
                <p className="text-xs text-stone">{m.dir === "in" ? t("chat.you") : isLocal ? t("local.name", { model: local.model }) : t("chat.claude")} <bdi>{clock(m.at, lang)}</bdi></p>
                <p dir="auto" className="whitespace-pre-wrap break-words">{m.text}</p>
              </li>
            ))}
            {isLocal && local.streaming !== undefined && (
              <li className="self-start">
                <p className="text-xs text-stone">{t("local.name", { model: local.model })}</p>
                <p dir="auto" className="whitespace-pre-wrap break-words">{local.streaming === "" ? t("local.thinking") : local.streaming}</p>
              </li>
            )}
          </ol>
        </section>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}
        className={`flex items-end gap-3 rounded-xl border bg-raised px-4 py-2.5 ${capable ? "border-strong" : "border-dashed border-strong opacity-80"}`}>
        <ChevronRight size={16} className="mb-2 shrink-0 text-stone" aria-hidden />
        <textarea rows={1} value={text} disabled={!capable} dir="auto" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }}
          aria-label={capable ? t("cmdbar.chatWith", { name: isLocal ? t("local.name", { model: local.model }) : label }) : t("cmdbar.placeholder")}
          aria-describedby="cmdbar-note" placeholder={t("cmdbar.placeholder")}
          className="max-h-32 min-h-8 min-w-0 flex-1 resize-none bg-transparent py-1 text-sm placeholder:text-stone disabled:cursor-not-allowed" />
        {show && <span className={`mb-1.5 shrink-0 text-xs tabular-nums ${over ? "text-torii" : "text-stone"}`}>{t("cmdbar.count", { n: text.length, max: CHAT_MAX })}</span>}
        <button type="submit" disabled={!capable || busy || text.trim() === "" || over} aria-label={t("cmdbar.send")}
          className="grid size-8 shrink-0 place-items-center rounded-md border border-hairline text-stone enabled:text-ink enabled:hover:bg-paper disabled:cursor-not-allowed">
          <ArrowRight size={14} aria-hidden className="rtl:-scale-x-100" />
        </button>
      </form>
      <p id="cmdbar-note" className="mt-1 px-1 text-xs text-stone">{capable ? t("cmdbar.hint") : reason}</p>
      {error !== undefined && <p role="alert" className="mt-1 px-1 text-xs text-torii">{error}</p>}
      {isLocal && local.error !== undefined && <p role="alert" className="mt-1 px-1 text-xs text-torii">{local.error === "offline" ? t("chat.offline") : t("chat.failed", { why: local.error })}</p>}
    </div>
  );
}
