// The connection to ZenArch on screen (P6-092). Three parts: a short word with its shape inside the header (LinkWord, the
// same for both headers, always the same width so nothing in the bar moves), a card under the header with the whole
// sentence and Retry (LinkCard, out of the flow), and one polite announcement per change of state (LinkSay).
import { RotateCw } from "lucide-react";
import { clock } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { down, tryNumber, TRIES } from "../lib/link.ts";
import type { Link, Phase } from "../lib/link.ts";
import type { Kind } from "../lib/rows.ts";
import { Shape } from "./Status.tsx";
import { WaitingMark } from "./WaitingMark.tsx";

const SHAPE: Record<Phase, Kind | "done"> = { connecting: "idle", live: "working", lost: "stuck", repairing: "stuck", repaired: "done", needs: "needs", denied: "needs", parked: "idle" };
const WORDS = [...(Object.keys(SHAPE) as Phase[]), "stopped"] as const;
/** A stop on purpose is at rest, not a fault: its own word and the quiet shape (P6-111). */
const wordOf = (link: Link): (typeof WORDS)[number] => (link.why === "stopped" ? "stopped" : link.phase);
const shapeOf = (link: Link): Kind | "done" => (link.why === "stopped" ? "idle" : SHAPE[link.phase]);

/** Words laid on top of each other: the widest one sets the width, so a change never moves what is beside it. */
function Steady({ words, now }: { words: string[]; now: string }) {
  return (
    <span className="grid">
      {words.map((w) => <span key={w} aria-hidden={w !== now} className={`col-start-1 row-start-1 whitespace-nowrap ${w === now ? "" : "invisible"}`}>{w}</span>)}
    </span>
  );
}

export function LinkWord({ link, t }: { link: Link; t: T }) {
  return (
    <>
      <span className="grid size-3.5 shrink-0 place-items-center"><Shape kind={shapeOf(link)} /></span>
      <Steady words={WORDS.map((w) => t(`link.word.${w}`))} now={t(`link.word.${wordOf(link)}`)} />
    </>
  );
}

/** The sentence, and what to do, when the human is needed. */
const NEEDS = { silent: ["link.needs", "link.needsHow"], safe: ["link.safe", "link.safeHow"], stopped: ["link.stopped", "link.stoppedHow"] } as const;

/** What a screen reader hears: once per change of state, not once per try. */
export function LinkSay({ link, t }: { link: Link; t: T }) {
  const text = link.phase === "lost" ? t("link.lostSay")
    : link.phase === "repairing" ? t("link.repairing")
    : link.phase === "repaired" ? `${t("link.repaired")}. ${t(`link.cause.${link.cause ?? "unknown"}`)}`
    : link.phase === "needs" ? `${t(NEEDS[link.why ?? "silent"][0])}. ${t(NEEDS[link.why ?? "silent"][1])}`
    : link.phase === "parked" ? `${t("link.parked")}. ${t("link.parkedHow")}`
    : "";
  return <p role="status" className="sr-only">{text}</p>;
}

/** The word of a connection with its shape, for every other connection that shows its state (P6-109). `more` says it in full. */
export function ConnState({ phase, more, t }: { phase: Phase; more?: string | undefined; t: T }) {
  return (
    <span className="inline-flex items-start gap-1.5">
      <span className="flex h-[1lh] items-center"><Shape kind={SHAPE[phase]} /></span>
      <span><span className="whitespace-nowrap">{t(`link.word.${phase}`)}{more !== undefined && ":"}</span> {more !== undefined && <bdi>{more}</bdi>}</span>
    </span>
  );
}

const BUTTON = {
  main: "min-h-10 bg-ink font-semibold text-paper",
  quiet: "min-h-9 border border-strong hover:border-ink",
};
/** The one Retry button: it keeps its width, and turns while the try the human asked for runs. `about` names the thing for a screen reader. */
export function RetryButton({ asked, onRetry, look = "quiet", about, t }: { asked: boolean; onRetry: () => void; look?: keyof typeof BUTTON; about?: string; t: T }) {
  const word = t(asked ? "link.trying" : "link.retry");
  return (
    <button type="button" onClick={onRetry} {...(about === undefined ? {} : { "aria-label": `${word} ${about}` })}
      className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 max-sm:min-h-11 ${BUTTON[look]}`}>
      {asked ? <WaitingMark silent size={18} ground={look === "main" ? "paper" : "ink"} label={t("wait.retry")} fallback={<RotateCw size={15} strokeWidth={2} aria-hidden />} /> : <RotateCw size={15} strokeWidth={2} aria-hidden />}
      <Steady words={[t("link.retry"), t("link.trying")]} now={word} />
    </button>
  );
}

interface CardProps { link: Link; seenAt: number | undefined; onRetry: () => void; t: T; lang: Lang }

export function LinkCard({ link, seenAt, onRetry, t, lang }: CardProps) {
  const parked = link.phase === "parked";
  // A waiting page that is looked at takes its turn in a moment: no card for that moment, unless the human pressed Retry.
  if (parked ? link.trying && link.asked !== true : !down(link) && link.phase !== "repaired") return null;
  const safe = link.phase === "needs" && link.why === "safe";
  const needs = NEEDS[link.why ?? "silent"];
  const title = link.phase === "lost" ? t("link.lost", { n: tryNumber(link), max: TRIES })
    : parked ? t("link.parked")
    : t(link.phase === "repairing" ? "link.repairing" : link.phase === "repaired" ? "link.repaired" : needs[0]);
  const picture = seenAt === undefined ? "" : t("link.lastPicture", { time: clock(new Date(seenAt).toISOString(), lang) });
  const more = link.phase === "lost" ? picture
    : link.phase === "repairing" ? `${t("link.repairingNow")} ${picture}`
    : link.phase === "repaired" ? t(`link.cause.${link.cause ?? "unknown"}`)
    : parked ? `${t("link.parkedHow")} ${picture}`
    : t(needs[1]);
  const button = "flex min-h-10 shrink-0 items-center gap-2 rounded-md bg-ink px-3 py-1.5 text-sm font-semibold text-paper transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 max-sm:min-h-11";
  return (
    // No height of its own: it stays under the header while the page scrolls, and nothing on the page moves for it.
    <div className="sticky top-(--head,0px) z-20 h-0">
      <div className="link-card absolute end-4 top-3 flex w-[min(26rem,calc(100%-2rem))] items-center gap-3 rounded-lg border border-strong bg-raised px-4 py-3 shadow-[0_6px_20px_-8px_rgb(0_0_0/0.35)] sm:end-6">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold tabular-nums"><Shape kind={shapeOf(link)} />{title}</p>
          {more !== "" && <p className="mt-1 text-xs text-stone">{more}</p>}
        </div>
        {safe ? <button type="button" className={button} onClick={() => location.reload()}>{t("link.safeOpen")}</button>
          : link.phase !== "repaired" && <RetryButton look="main" asked={link.asked === true} onRetry={onRetry} t={t} />}
      </div>
    </div>
  );
}
