// The command bar (#88, #115, #142), with attachments and dictation: talk to the selected session when it has a live ZenArch channel.
// Other sessions stay read only and the bar says why. Messages are shown as plain text, never as HTML.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Chat } from "../hooks/useChat.ts";
import { useAttachments } from "../hooks/useAttachments.ts";
import { useVoice } from "../hooks/useVoice.ts";
import { useQuickStart } from "../hooks/useQuickStart.ts";
import type { LocalChat } from "../hooks/useLocalChat.ts";
import { localNote, readyIds } from "../lib/attachments.ts";
import { checkOf, claudeOn, starters as startersOf } from "../lib/check-card.ts";
import { openConnect } from "../lib/connect-call.ts";
import { claudeChatOf } from "../lib/claude-chat.ts";
import { fallbackOffered } from "../lib/claude-fallback.ts";
import { LocalOffer } from "./LocalOffer.tsx";
import { canAnswer, CHAT_MAX, sendChat } from "../lib/chat.ts";
import { boxAfterSend, draftKey, getDraft, isWaiting, setDraft } from "../lib/composer.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { whyOf } from "../lib/wait-why.ts";
import { joinText } from "../lib/voice.ts";
import { dockState } from "../lib/chat-size.ts";
import type { ChatSize } from "../lib/chat-size.ts";
import { ChipList } from "./AttachChips.tsx";
import { ChatHeader } from "./ChatHeader.tsx";
import { ChatLog } from "./ChatLog.tsx";
import type { Failed } from "./ChatLog.tsx";
import { Composer } from "./Composer.tsx";
import { AttachButton, MicButton } from "./ComposerButtons.tsx";
import { ComposerFooter } from "./ComposerFooter.tsx";
import { ModelPicker } from "./ModelPicker.tsx";
import { ModeMenu } from "./ModeMenu.tsx";
import { useChatMode } from "../hooks/useChatMode.ts";
import { ChatError } from "./ChatError.tsx";
import { GatewayOffer } from "./GatewayOffer.tsx";
import { WaitingMark } from "./WaitingMark.tsx";
import { useSavedGateway } from "../hooks/useSavedGateway.ts";
import { offerNow } from "../lib/gateway-view.ts";
import type { WatchView } from "../lib/gateway-view.ts";
import type { Assistant } from "../lib/prefs.ts";
import { usePendingAsk } from "../hooks/usePendingAsk.ts";
import { useSendQueue } from "../hooks/useSendQueue.ts";
import { afterSend } from "../lib/send-queue.ts";
import type { Queued } from "../lib/send-queue.ts";
import { QueuedMessages } from "./QueuedMessages.tsx";
import type { Decision } from "../lib/decisions.ts";

interface Props { /** `local` is headless Claude's conversation, not the local model's (board amendment of rule 4, 18/12/2026). */ headless?: boolean; /** The protection badge of the session (P6-151). */ badge?: ReactNode; t: T; lang: Lang; session?: string; name?: string; chat: Chat; local: LocalChat; /** Who answers, from the assistant choice. */ target: "claude" | "local"; /** The project menu under the box (ChatTools). */ tools: ReactNode; /** The usage line (UsageLine). */ usage: ReactNode; /** The open local thread. */ thread: string; /** The browser has speech recognition. */ voice: boolean; /** Dictation is on in Settings. */ voiceOn: boolean; onVoiceOn: () => void; onAssistant: (a: Assistant) => void; onNewChat: () => void; /** Select a Claude session (the one the first message started). */ onSession: (id: string) => void; /** The size of the chat panel (P6-135) and how to change it. */ size: ChatSize; onSize: (s: ChatSize) => void; /** The live watch of the active gateway (P6-132). */ watch?: WatchView | undefined; /** The pending permission requests, from the live stream. */ decisions?: Decision[] | undefined }

export function CommandBar({ t, lang, session, name, chat, local, target, tools, usage, thread, voice, voiceOn, onVoiceOn, onAssistant, onNewChat, onSession, size, onSize, watch, badge, headless = false, decisions }: Props) {
  const isLocal = local.enabled && (target === "local" || headless);
  const capable = isLocal || (session !== undefined && chat.live.has(session));
  // P1-048: with Claude as the target the box is always on; without an open chat, Enter starts one.
  const quick = !isLocal && target === "claude" && !capable;
  const qs = useQuickStart(onSession);
  const messages = isLocal ? local.messages : chat.messages;
  const key = draftKey(isLocal ? (thread === "default" ? "local" : { thread }) : { session: session ?? "" });
  const [text, setText] = useState(() => getDraft(key));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // The permission mode for new Claude chats (P1-046), shared by the footer and the + menu.
  const [mode, setMode] = useChatMode();
  const [failed, setFailed] = useState<(Failed & { key: string }) | undefined>();
  const queue = useSendQueue();
  useEffect(() => { setText(getDraft(key)); setError(undefined); }, [key]);
  const textRef = useRef(text);
  textRef.current = text;
  const keyRef = useRef(key);
  keyRef.current = key;
  const edit = (v: string): void => { textRef.current = v; setText(v); setDraft(key, v); };
  const att = useAttachments(key, isLocal ? "_local" : session ?? "");
  const mic = useVoice(lang, (spoken) => edit(joinText(textRef.current, spoken)));
  const [drag, setDrag] = useState(false);
  const ids = readyIds(att.chips);
  const note = localNote(att.chips, isLocal && !headless, local.images); // Claude reads attached files with its own tools
  const holding = att.chips.some((c) => c.state === "uploading") || note === "noImages";
  useEffect(() => mic.stop, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = useSavedGateway();
  const sender = headless ? t("chat.claude") : isLocal ? t("local.name", { model: local.model === "" ? t("cs.auto") : local.model }) : t("chat.claude");

  /** The box empties the moment a typed message is sent (P6-163); a starter or a retry leaves it alone. */
  const takeBox = (raw: string): { key: string; text: string } | undefined => {
    const now = textRef.current;
    if (raw === "" || now.trim() !== raw) return undefined;
    edit("");
    return { key, text: now };
  };
  /** A failed send puts the text back, in its own chat, unless something new was typed there. */
  const giveBack = (typed: { key: string; text: string } | undefined, ok: boolean): void => {
    if (typed === undefined || ok) return;
    if (keyRef.current === typed.key) edit(boxAfterSend(textRef.current, typed.text, ok));
    else setDraft(typed.key, boxAfterSend(getDraft(typed.key), typed.text, ok));
  };
  /** Send `body`; only a message that never reached the server stays in a failed bubble with Retry and Edit (P6-163). */
  const submit = async (raw: string, again = false, queued?: Queued): Promise<void> => {
    const files = queued?.files ?? (again ? [] : ids);
    const body = raw === "" && files.length > 0 ? t("attach.auto") : raw;
    if (quick) {
      if (busy || body === "" || body.length > CHAT_MAX) return;
      mic.stop();
      setBusy(true);
      const typed = takeBox(raw);
      const ok = await qs.start(body);
      setBusy(false);
      giveBack(typed, ok);
      return;
    }
    if (!capable || holding || body === "" || body.length > CHAT_MAX) return;
    // While a reply runs the box stays usable: the message waits in the page and goes when the reply ends (P6-163).
    if (isLocal && queued === undefined && (busy || local.streaming !== undefined)) {
      if (!queue.room(key)) return setError(t("chat.queued.full"));
      queue.add({ key, text: body, files });
      takeBox(raw);
      att.clear();
      return;
    }
    if (busy) return;
    mic.stop();
    setBusy(true);
    setError(undefined);
    setFailed(undefined);
    const typed = takeBox(raw);
    let sent: boolean;
    if (isLocal) {
      const out = await local.send(body, files, headless ? mode : undefined, again);
      // The server is busy (another page or tab took the slot): the message keeps its place and is tried again soon.
      if (out === "busy") { queue.add({ key, text: body, files }, true); queue.hold(); }
      sent = out !== "not-sent";
    }
    else {
      const r = await sendChat(session ?? "", body, ids);
      sent = r.ok;
      if (r.ok) { chat.append(r.message); chat.refresh(); }
      else setError(r.why === undefined ? t("chat.offline") : t("chat.failed", { why: r.why }));
    }
    setBusy(false);
    const after = afterSend(sent, queued !== undefined);
    if (after === "clear") att.clear();
    else if (after === "failed") setFailed({ text: body, key });
    giveBack(typed, sent);
  };
  const idle = !busy && local.streaming === undefined;
  useEffect(() => {
    if (!isLocal || !idle || queue.held) return;
    const next = queue.take(key);
    if (next !== undefined) void submit(next.text, false, next);
  }, [isLocal, idle, queue.held, queue.items, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = failed !== undefined && failed.key === key ? failed : undefined;
  // One button at most (P6-163): a message that never arrived has Retry in its bubble; a cut reply has Continue in its own; a
  // message the server holds with no reply runs again, as the same message.
  const last = isLocal ? messages.at(-1) : undefined;
  const retry = here === undefined && last?.dir === "in" ? () => void submit(last.text, true) : undefined;
  const onContinue = isLocal && headless && last?.cut === true && local.streaming === undefined ? () => void submit(t("chat.continue.prompt")) : undefined;
  const reason = isLocal ? "" : target === "local" ? t("cmdbar.localSetup") : session === undefined ? t(chat.live.size === 0 ? "cmdbar.noLive" : "cmdbar.pick") : capable ? "" : t("cmdbar.readOnly");
  const title = isLocal ? sender : name ?? "";
  const waiting = !isLocal && isWaiting(messages, Date.now());
  // F: a Claude chat that proved it answers hides "Connect a model" at once. G: a late reply says why, from the session's proven state.
  const offer = saved.name !== "" && fallbackOffered({ target, chat: claudeChatOf(chat.states), localEnabled: saved.enabled, localDown: watch?.watch?.state === "down" });
  const claudeReady = target === "claude" && Object.values(chat.states).some(canAnswer);
  const w = !isLocal && waiting ? whyOf(session === undefined ? undefined : chat.states[session]) : undefined;
  // Headless Claude stops at a permission request: its card comes into the chat at the waiting spot (P6-163).
  const asks = usePendingAsk(headless && local.streaming !== undefined, decisions);
  const why = asks.length > 0 ? { text: t("wait.why.permission") } : w === undefined ? undefined : { text: t(w.key), ...(w.newChat ? { action: { label: t("wait.why.new"), run: onNewChat } } : w.connect === true ? { action: { label: t("cs.claude.unavail.go"), run: openConnect } } : {}) };

  const checkRows = isLocal ? [...messages].reverse().map(checkOf).find((r) => r !== undefined) : undefined;
  const starterKeys = isLocal ? startersOf(messages, claudeOn(checkRows)) : [];
  const wide = size === "full";
  const room = wide ? "mx-auto w-full max-w-[44rem]" : "";
  return (
    <div className={`flex h-full min-h-0 flex-col ${drag ? "rounded-xl outline-2 outline-dashed outline-torii" : ""}`}
      onDragOver={(e) => { if (capable && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false); }}
      onDrop={(e) => { setDrag(false); if (capable && e.dataTransfer.files.length > 0) { e.preventDefault(); att.add([...e.dataTransfer.files]); } }}>
      <ChatHeader t={t} title={title} size={size} state={dockState({ capable, quick, down: isLocal && !headless && watch?.watch?.state === "down" })} onSize={onSize} {...(badge !== undefined ? { badge } : {})} />
      {drag && <p role="status" className="px-4 pt-1 text-xs text-torii">{t("attach.drop")}</p>}
      {capable ? (
        <ChatLog t={t} lang={lang} scope={key} messages={messages} senderOut={sender} waiting={waiting} streaming={isLocal ? local.streaming : undefined} why={why} work={headless ? { activity: local.activity, heardAt: local.heardAt } : undefined} asks={asks.length > 0 ? { list: asks, onNeeds: () => { location.hash = "needs"; } } : undefined} fill={wide ? "wide" : true} starters={{ keys: starterKeys, onPick: (text) => void submit(text) }} actions={isLocal ? local.actions : undefined}
          tail={isLocal && !headless && watch !== undefined && (offerNow(watch) !== undefined || watch.watch?.switched !== undefined) ? <GatewayOffer t={t} view={watch} from={saved.gateways.find((g) => g.id === watch.watch?.gatewayId)?.name ?? ""} /> : undefined}
          onContinue={onContinue} failed={here} onRetry={() => void submit(here?.text ?? "")} onEdit={() => { if (here) { edit(here.text); setFailed(undefined); } }} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-sm text-stone">
          {offer && <LocalOffer t={t} name={saved.name} onYes={() => onAssistant("local")} />}
          <p className={offer ? "mt-3" : ""}>{local.enabled ? t("dock.blank") : claudeReady ? t("cmdbar.pick") : t("cs.blank")}</p>
          {!local.enabled && !claudeReady && <button type="button" onClick={openConnect} className="mt-3 min-h-10 rounded-full border border-strong px-3.5 text-ink transition-transform active:scale-[0.97]">{t("cs.blank.go")}</button>}
        </div>
      )}
      <div className={`shrink-0 px-3 pt-2 pb-3 ${room}`}>
      <Composer t={t} value={text} onChange={edit} onSend={() => submit(text.trim())} capable={capable || quick} busy={busy}
        queue={isLocal} files={ids.length} blocked={holding} onFiles={att.add} onStop={isLocal && local.streaming !== undefined ? local.stop : undefined}
        leading={<AttachButton t={t} onFiles={att.add} disabled={busy || !capable} onNewChat={onNewChat} mode={mode} onMode={setMode} />}
        trailing={<>{voice && <MicButton t={t} listening={mic.listening} onToggle={mic.listening ? mic.stop : mic.start} disabled={busy || !(capable || quick)} on={voiceOn} onTurnOn={() => { onVoiceOn(); if (capable || quick) mic.start(); }} />}</>}
        footer={<ComposerFooter t={t} god={mode === "bypassPermissions"} branch={target === "local" ? null : chat.branch} project={tools} usage={usage} mode={<ModeMenu t={t} value={mode} onPick={setMode} />} picker={<ModelPicker t={t} target={target} localEnabled={local.enabled} model={local.model} onAssistant={onAssistant} />} />}
        above={<>
          <QueuedMessages t={t} items={queue.items.filter((q) => q.key === key)} name={sender} onRemove={queue.remove} />
          <ChipList t={t} chips={att.chips} onRemove={att.remove} />
          {note !== undefined && <p role="status" className="mb-2 text-xs text-torii">{t(note === "noImages" ? "attach.noImages" : "attach.pdfLocal")}</p>}
          {mic.listening && <p className="mb-2 text-xs text-stone" dir="auto"><span className="sr-only">{t("voice.listening")}: </span>{mic.interim}</p>}
          {mic.error !== undefined && <p role="alert" className="mb-2 text-xs text-torii">{t(mic.error)}</p>}
        </>}
        label={capable ? t("cmdbar.chatWith", { name: title }) : t("cmdbar.placeholder")} describedBy="cmdbar-note" />
      {quick ? (
        <p id="cmdbar-note" role="status" className={`mt-1 flex items-start gap-2 px-1 text-xs ${qs.state.step === "failed" ? "text-torii" : "text-stone"}`}>
          {qs.state.step === "starting" && <WaitingMark size={18} label={t("wait.start")} what={t("wait.start.slow")} late={t("wait.late")} className="shrink-0" />}
          {qs.state.step === "starting" ? t("quick.starting", { folder: qs.state.folder })
            : qs.state.step === "failed" ? t("quick.failed", { why: qs.state.why === "noTerminal" ? t("launch.noTerminal") : qs.state.why === "noChannel" ? t("cs.claude.unavail") : qs.state.why === "timeout" ? t("launch.timeout") : qs.state.why })
            : t("quick.hint")}
        </p>
      ) : !capable && <p id="cmdbar-note" className="mt-1 px-1 text-xs text-stone">{reason}</p>}
      {error !== undefined && <p role="alert" className="mt-1 px-1 text-xs text-torii">{error}</p>}
      {isLocal && local.error !== undefined && <ChatError key={local.error} t={t} lang={lang} code={local.errorCode} raw={local.error} onRetry={retry} />}
      </div>
    </div>
  );
}
