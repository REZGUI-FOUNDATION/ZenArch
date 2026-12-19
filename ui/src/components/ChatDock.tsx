// The chat above every tab, in three sizes (P6-135, docs/design/P6-125-connect-first.md section 7): a round button with the mark
// (min), a panel beside the page (side, the page makes room from 900 px; below that a drawer over a dimmed page, folded until opened, P6-163) and the full page (full). It is mounted once for the
// whole cockpit, so a change of tab or of size keeps the conversation, the draft, the attachments and the running reply. The
// size is remembered in the prefs. Escape leaves the full page; Ctrl or Cmd with "." opens and folds, with no animation.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { useChatSide } from "../hooks/useChatSide.ts";
import type { Sitrep } from "../lib/api.ts";
import { dockState, escapeSize, isChatKey, shownSize, sizeNow, toggleSize, unreadSince } from "../lib/chat-size.ts";
import { useNarrow } from "../hooks/useNarrow.ts";
import type { ChatSize } from "../lib/chat-size.ts";
import { isWaiting } from "../lib/composer.ts";
import type { Lang, T } from "../lib/i18n.ts";
import type { WatchView } from "../lib/gateway-view.ts";
import { sessionName } from "../lib/newchat.ts";
import { badge } from "../lib/places.ts";
import type { Assistant } from "../lib/prefs.ts";
import type { Decision } from "../lib/decisions.ts";
import { toRows } from "../lib/rows.ts";
import { useRegister } from "../hooks/useRegister.ts";
import { sessionId } from "../lib/lead-mark.ts";
import { ProtectionBadge } from "./ProtectionBadge.tsx";
import { ChatTools } from "./ChatTools.tsx";
import { CommandBar } from "./CommandBar.tsx";
import { UsageLine } from "./UsageLine.tsx";
import { MarkDrawing } from "./WaitingMark.tsx";

interface Props {
  s: Sitrep;
  now: number;
  t: T;
  lang: Lang;
  side: ReturnType<typeof useChatSide>;
  assistant: Assistant | undefined;
  onAssistant: (a: Assistant) => void;
  /** The size the human saved, or undefined the first time. */
  saved: ChatSize | undefined;
  onSaved: (s: ChatSize) => void;
  voice: boolean;
  voiceOn: boolean;
  onVoiceOn: () => void;
  noticeSeen: boolean;
  onNoticeSeen: () => void;
  /** The live watch of the active local gateway (P6-132). */
  watch?: WatchView | undefined;
  /** The pending permission requests (the live stream), for the cards of a headless reply (P6-163). */
  decisions?: Decision[] | undefined;
}

const DOT = { ready: "bg-moss", start: "bg-ochre", off: "bg-stone", down: "bg-torii" } as const;

export function ChatDock({ s, now, t, lang, side, assistant, onAssistant, saved, onSaved, voice, voiceOn, onVoiceOn, noticeSeen, onNoticeSeen, watch, decisions }: Props) {
  const { picked, setPicked, chat, threads, claude } = side;
  const target = assistant === "local" ? "local" : "claude";
  // Headless Claude answers (board amendment of rule 4, 18/12/2026) unless a live channel chat is picked: the advanced mode.
  const headless = target === "claude" && claude.enabled && !(picked !== undefined && chat.live.has(picked));
  const local = headless ? claude : side.local;
  const isLocal = local.enabled && (target === "local" || headless);
  const capable = isLocal || (picked !== undefined && chat.live.has(picked));
  const quick = !isLocal && target === "claude" && !capable;
  const chosen = sizeNow(saved, local.enabled || chat.live.size > 0);
  // P6-163: on a narrow window the side panel is a drawer, folded until opened, so it never covers a button of the page.
  const narrow = useNarrow();
  const [shut, setShut] = useState(true);
  const size = shownSize(chosen, narrow, shut);
  // A change from the keyboard has no animation: it is done a hundred times a day.
  const [instant, setInstant] = useState(false);
  const change = (next: ChatSize, fromKey = false): void => {
    setInstant(fromKey);
    setShut(next === "min");
    // Folding the drawer of a narrow window keeps the saved size: a wide window still shows its panel.
    if (!(narrow && next === "min" && chosen === "side")) onSaved(next);
  };
  const narrowNow = useRef(narrow);
  narrowNow.current = narrow;
  // Another page was opened (a link in the chat, the sidebar): on a narrow window the drawer folds so the page shows.
  useEffect(() => {
    const fold = (): void => { if (narrowNow.current) setShut(true); };
    addEventListener("hashchange", fold);
    return () => removeEventListener("hashchange", fold);
  }, []);
  const latest = useRef({ size, change });
  latest.current = { size, change };

  const register = useRegister(s.to);
  const rows = useMemo(() => toRows(s, register), [s, register]);
  const names = useMemo(() => new Map(rows.flatMap((r) => (r.session !== undefined ? [[r.session, r.name] as const] : []))), [rows]);
  const name = picked !== undefined ? (rows.find((r) => r.session === picked)?.name ?? sessionName(picked, names, chat.cwd) ?? t("chat.newSession")) : undefined;
  const [newChat, setNewChat] = useState(0);
  const tools = <ChatTools newChat={newChat} t={t} target={target} localEnabled={side.local.enabled} onAssistant={onAssistant} session={picked} live={chat.live} names={names}
    onSession={setPicked} onLeaveSession={() => setPicked(undefined)} threads={threads} noticeSeen={noticeSeen} onNoticeSeen={onNoticeSeen} cwd={target === "local" ? null : chat.cwd} />;

  // The page makes room for the side panel (styles.css, from 900 px wide).
  useLayoutEffect(() => {
    document.documentElement.dataset["chat"] = size;
    return () => { delete document.documentElement.dataset["chat"]; };
  }, [size]);

  const panel = useRef<HTMLElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  // Focus goes to the box on open and back to the button on close.
  const before = useRef(size);
  useEffect(() => {
    const was = before.current;
    before.current = size;
    if (was === size) return;
    if (was === "min") window.setTimeout(() => panel.current?.querySelector("textarea")?.focus({ preventScroll: true }), 0);
    else if (size === "min" && (panel.current?.contains(document.activeElement) === true || document.activeElement === document.body)) fab.current?.focus({ preventScroll: true });
  }, [size]);

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const cur = latest.current;
      if (isChatKey(e)) { e.preventDefault(); cur.change(toggleSize(cur.size), true); }
      else if (e.key === "Escape" && cur.size === "full" && !document.querySelector("[aria-modal=true]")) { e.preventDefault(); cur.change(escapeSize(cur.size), true); }
      else if (e.key === "Escape" && cur.size === "side" && narrowNow.current && !document.querySelector("[aria-modal=true]")) { e.preventDefault(); cur.change("min", true); }
    };
    const pointer = (): void => setInstant(false);
    addEventListener("keydown", key);
    addEventListener("pointerdown", pointer);
    return () => { removeEventListener("keydown", key); removeEventListener("pointerdown", pointer); };
  }, []);

  // Replies that came while the chat was folded.
  const messages = isLocal ? local.messages : chat.messages;
  const scope = isLocal ? threads.thread : picked ?? "";
  const since = useRef(Date.now());
  useEffect(() => { since.current = Date.now(); }, [scope]);
  useEffect(() => { if (size !== "min") since.current = Date.now(); }, [size, messages]);
  const unread = size === "min" ? unreadSince(messages, since.current) : 0;
  const waiting = isLocal ? local.streaming === "" : isWaiting(messages, now);
  const state = dockState({ capable, quick, down: isLocal && !headless && watch?.watch?.state === "down" });

  return (
    <>
      {narrow && size === "side" && <div aria-hidden className="chat-scrim" data-instant={instant ? "true" : undefined} onClick={() => change("min")} />}
      <section ref={panel} id="chat-dock" aria-label={t("dock.title")} data-size={size} data-instant={instant ? "true" : undefined} inert={size === "min"} className="chat-panel">
        <CommandBar t={t} lang={lang} chat={chat} local={local} headless={headless} voice={voice} voiceOn={voiceOn} onVoiceOn={onVoiceOn} onNewChat={() => setNewChat((n) => n + 1)} onSession={setPicked}
          target={target} tools={tools} usage={<UsageLine t={t} lang={lang} quota={s.quota} line={chat.line} now={now} />} thread={threads.thread} onAssistant={onAssistant}
          size={size} onSize={(next) => change(next)} watch={watch} decisions={decisions} {...(picked !== undefined ? { badge: <ProtectionBadge p={register.get(sessionId(picked))?.protection} name={name ?? picked.slice(0, 8)} t={t} /> } : {})} {...(picked !== undefined ? { session: picked } : {})} {...(name !== undefined ? { name } : {})} />
      </section>
      <button ref={fab} type="button" className="chat-fab" data-on={size === "min" ? "true" : "false"} data-instant={instant ? "true" : undefined} inert={size !== "min"} aria-controls="chat-dock" aria-expanded={size !== "min"}
        aria-label={unread > 0 ? t("dock.openN", { n: unread }) : t("dock.open")} title={t("dock.open")} onClick={() => change("side")}>
        <MarkDrawing size={32} ground="paper" still={!waiting} />
        <span aria-hidden className={`absolute end-[3px] top-[3px] size-3.5 rounded-full border-2 border-paper ${DOT[state]}`} />
        {unread > 0 && <span aria-hidden className="absolute start-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-torii px-1 text-[11px] leading-none font-semibold tabular-nums text-on-accent ring-2 ring-paper">{badge(unread)}</span>}
        <span className="sr-only">{t(`dock.${state}`)}</span>
      </button>
    </>
  );
}
