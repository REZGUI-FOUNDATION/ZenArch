// The tiles of the connect screen (P6-134): Claude and ChatGPT on top, then one wide card with the gateways on this computer.
// Letter tiles, not company logos. A dot never stands alone: a word is always next to it.
import { claudeDot, DOT_WORD } from "../lib/connect-screen.ts";
import type { ClaudeState, Dot, Tile } from "../lib/connect-screen.ts";
import type { T } from "../lib/i18n.ts";

const DOT: Record<Dot, string> = { ready: "bg-moss", key: "bg-ochre", bad: "bg-torii", off: "bg-transparent ring-[1.5px] ring-strong ring-inset" };
const PRESS = "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";
const ICON = "grid size-11 flex-none place-items-center rounded-[10px] bg-ink font-sans text-[19px] leading-none font-semibold text-paper";

export function DotWord({ dot, word }: { dot: Dot | "seek"; word: string }) {
  return <small className="flex items-center justify-center gap-1.5 text-[13px] text-stone"><span aria-hidden className={`size-[9px] flex-none rounded-full ${dot === "seek" ? "bg-strong" : DOT[dot]}`} />{word}</small>;
}

interface PickProps { t: T; seeking: boolean; chosen: string; onChoose: (id: string) => void }

export function ClaudeTile({ t, seeking, chosen, onChoose, state }: PickProps & { state: ClaudeState }) {
  const dot = claudeDot(state);
  return (
    <button type="button" aria-pressed={chosen === "claude"} disabled={seeking} onClick={() => onChoose("claude")}
      className={`${PRESS} flex min-h-[76px] w-full items-center gap-3 rounded-xl border bg-raised p-3.5 text-start max-sm:flex-col max-sm:items-start ${chosen === "claude" ? "border-ink shadow-[inset_0_0_0_1px_var(--ink)]" : "border-hairline"}`}>
      <span aria-hidden className={ICON}>C</span>
      <span><b className="block leading-snug font-semibold">Claude</b>
        <span className="flex"><DotWord dot={seeking ? "seek" : dot} word={t(seeking ? "cs.dot.seek" : state === "connected" ? "cs.claude.connected" : state === "plan" ? "cs.claude.plan" : DOT_WORD[dot])} /></span></span>
    </button>
  );
}

export function SoonTile({ t }: { t: T }) {
  return (
    <button type="button" disabled className="flex min-h-[76px] w-full cursor-default items-center gap-3 rounded-xl border border-dashed border-hairline p-3.5 text-start text-stone max-sm:flex-col max-sm:items-start">
      <span aria-hidden className={`${ICON} bg-sunken text-stone`}>G</span>
      <span><b className="block leading-snug font-semibold">ChatGPT</b><small className="text-[13px]">{t("cs.soon")}</small></span>
    </button>
  );
}

export function GatewayTile({ t, tile, seeking, chosen, onChoose }: PickProps & { tile: Tile }) {
  const off = !seeking && tile.dot === "off";
  return (
    <button type="button" aria-pressed={chosen === tile.id} disabled={seeking} onClick={() => onChoose(tile.id)}
      className={`${PRESS} flex flex-col items-center gap-2 rounded-[10px] border px-1.5 py-3 text-center ${off ? "border-dashed border-hairline" : "border-transparent bg-sunken"} ${chosen === tile.id ? "border-ink! border-solid! shadow-[inset_0_0_0_1px_var(--ink)]" : ""}`}>
      <span aria-hidden className={`${ICON} ${off ? "bg-sunken! text-stone!" : ""}`}>{tile.letter}</span>
      <span><b dir="ltr" className="block leading-snug font-semibold">{tile.name}</b>
        <DotWord dot={seeking ? "seek" : tile.dot} word={t(seeking ? "cs.dot.seek" : DOT_WORD[tile.dot])} /></span>
    </button>
  );
}
