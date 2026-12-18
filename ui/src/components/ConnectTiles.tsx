// The tiles of the connect screen (P6-134): Claude and ChatGPT on top, then one wide card with the gateways on this computer.
// Each tile shows its product's icon, with the letter as the fallback (ToolIcon.tsx). A dot never stands alone: a word is always next to it.
import { claudeDot, DOT_WORD } from "../lib/connect-screen.ts";
import type { ClaudeState, Dot, Tile } from "../lib/connect-screen.ts";
import { CLAUDE_CHAT_WORD, claudeChatDot } from "../lib/claude-chat.ts";
import type { ClaudeChat } from "../lib/claude-chat.ts";
import type { T } from "../lib/i18n.ts";
import { ToolIcon } from "./ToolIcon.tsx";

const DOT: Record<Dot, string> = { ready: "bg-moss", key: "bg-ochre", bad: "bg-torii", off: "bg-transparent ring-[1.5px] ring-strong ring-inset" };
const PRESS = "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";

export function DotWord({ dot, word }: { dot: Dot | "seek"; word: string }) {
  return <small className="flex items-center justify-center gap-1.5 text-[13px] text-stone"><span aria-hidden className={`size-[9px] flex-none rounded-full ${dot === "seek" ? "bg-strong" : DOT[dot]}`} />{word}</small>;
}

interface PickProps { t: T; seeking: boolean; chosen: string; onChoose: (id: string) => void }

/** The Claude tile says what the chat can do, not only that Claude Code is set up: ready, no chat yet, starting or not answering. */
export function ClaudeTile({ t, seeking, chosen, onChoose, state, chat }: PickProps & { state: ClaudeState; chat?: ClaudeChat | undefined }) {
  const known = state === "connected" && chat !== undefined;
  const dot = known ? claudeChatDot(chat) : claudeDot(state);
  return (
    <button type="button" aria-pressed={chosen === "claude"} disabled={seeking} onClick={() => onChoose("claude")}
      className={`${PRESS} flex min-h-[76px] w-full items-center gap-3 rounded-xl border bg-raised p-3.5 text-start max-sm:flex-col max-sm:items-start ${chosen === "claude" ? "border-ink shadow-[inset_0_0_0_1px_var(--ink)]" : "border-hairline"}`}>
      <ToolIcon id="claude" letter="C" />
      <span><b className="block leading-snug font-semibold">Claude</b>
        <span className="flex"><DotWord dot={seeking ? "seek" : dot} word={t(seeking ? "cs.dot.seek" : state === "headless" ? "cs.claude.ready" : state === "check" ? "cs.claude.check" : state === "signin" ? "cs.claude.signin" : known ? CLAUDE_CHAT_WORD[chat] : state === "connected" ? "cs.claude.connected" : state === "plan" ? "cs.claude.plan" : DOT_WORD[dot])} /></span></span>
    </button>
  );
}

export function SoonTile({ t }: { t: T }) {
  return (
    <button type="button" disabled className="flex min-h-[76px] w-full cursor-default items-center gap-3 rounded-xl border border-dashed border-hairline p-3.5 text-start text-stone max-sm:flex-col max-sm:items-start">
      <ToolIcon id="chatgpt" letter="G" quiet />
      <span><b className="block leading-snug font-semibold">ChatGPT</b><small className="text-[13px]">{t("cs.soon")}</small></span>
    </button>
  );
}

export function GatewayTile({ t, tile, seeking, chosen, onChoose }: PickProps & { tile: Tile }) {
  const off = !seeking && tile.dot === "off";
  return (
    <button type="button" aria-pressed={chosen === tile.id} disabled={seeking} onClick={() => onChoose(tile.id)}
      className={`${PRESS} flex flex-col items-center gap-2 rounded-[10px] border px-1.5 py-3 text-center ${off ? "border-dashed border-hairline" : "border-transparent bg-sunken"} ${chosen === tile.id ? "border-ink! border-solid! shadow-[inset_0_0_0_1px_var(--ink)]" : ""}`}>
      <ToolIcon id={tile.id} letter={tile.letter} quiet={off} />
      <span><b dir="ltr" className="block leading-snug font-semibold">{tile.name}</b>
        <DotWord dot={seeking ? "seek" : tile.dot} word={t(seeking ? "cs.dot.seek" : off && tile.install !== undefined ? "cs.dot.installed" : DOT_WORD[tile.dot])} /></span>
    </button>
  );
}
