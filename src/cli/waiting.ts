// The moving mark in the terminal (P6-146): one line, redrawn in place. An arc of torii light sweeps over a dim arc, above
// the three dots, and the words say what ZenArch waits for. It shows after 300 ms (a quick step never flashes) and after 10 s
// it says what it waits for in more words. It never turns for ever: after a minute it stops moving and says so.
// Only on a real terminal with colour. A pipe, CI, NO_COLOR, TERM=dumb or --no-wait get no redraw: the command's own plain
// lines are the whole output. The cursor is shown again at the end, on error and on Ctrl+C.
import { glyphs, paint, type Depth, type Glyphs } from "./banner.ts";

export const SHOW_MS = 300;
export const LINE_MS = 10_000;
export const LATE_MS = 60_000;
const TICK_MS = 90;
const ARC = 5;
/** Cells of the sweep: the light crosses the arc, then rests for two beats. */
const PERIOD = ARC + 2;

export interface Env {
  isTTY: boolean;
  depth: Depth;
  env: Record<string, string | undefined>;
  /** --no-wait: the icon and autostart. */
  noWait?: boolean;
}

/** True only for a real terminal with colour that nobody asked to stay quiet. */
export function canRedraw(e: Env): boolean {
  if (!e.isTTY || e.noWait === true || e.depth === 1) return false;
  const v = e.env;
  if (v["NO_COLOR"] !== undefined && v["NO_COLOR"] !== "") return false;
  if (v["CI"] !== undefined && v["CI"] !== "" && v["CI"] !== "0" && v["CI"] !== "false") return false;
  return v["TERM"] !== "dumb";
}

/** The words after `elapsedMs`: the label, then `what` after 10 s, then a line that says there is no answer. */
export function wordsAt(elapsedMs: number, label: string, what: string | undefined): string {
  if (elapsedMs >= LATE_MS) return `${label}: no answer after a minute. Press Ctrl+C to stop.`;
  return elapsedMs >= LINE_MS && what !== undefined ? what : label;
}

/** One frame: the arc (the light at `step`), the three dots, the words. No newline. Plain text when depth is 1. */
export function frame(step: number, words: string, depth: Depth, g: Glyphs, moving = true): string {
  const at = moving ? step % PERIOD : -1;
  const cells = Array.from({ length: ARC }, (_, i) => {
    const ch = i === 0 || i === ARC - 1 ? g.lo : g.hi;
    return paint(ch, i === at ? "torii" : "dim", depth);
  }).join("");
  const dots = [0, 1, 2].map(() => paint(g.dot, "ink", depth)).join(" ");
  return `  ${cells}  ${dots}  ${paint(words, "dim", depth)}`;
}

export const HIDE = "\x1b[?25l";
export const SHOW = "\x1b[?25h";
export const CLEAR = "\r\x1b[K";

export interface Sink {
  write(s: string): unknown;
}

export interface Waiter {
  /** Starts the line. It shows after 300 ms, or at once with `still`. Returns the function that ends it. */
  start(label: string, what?: string, opts?: { still?: boolean }): () => void;
  /** Runs `job` with the line on, and ends it however `job` ends. */
  during<T>(label: string, job: () => Promise<T> | T, what?: string, opts?: { still?: boolean }): Promise<T>;
  readonly redraws: boolean;
}

interface Deps extends Env {
  sink: Sink;
  glyphs: Glyphs;
  now?: () => number;
  /** The process, for the Ctrl+C and exit hooks. Tests pass a small emitter. */
  proc?: Pick<NodeJS.Process, "once" | "off" | "exit">;
}

/** A waiter that draws on `sink` when the terminal allows it, and does nothing at all otherwise. */
export function waiter(d: Deps): Waiter {
  const redraws = canRedraw(d);
  const now = d.now ?? Date.now;
  const proc = d.proc ?? process;
  const start: Waiter["start"] = (label, what, opts) => {
    if (!redraws) return () => undefined;
    const t0 = now();
    let step = 0;
    let drawn = false;
    let ended = false;
    const draw = (): void => {
      const elapsed = now() - t0;
      d.sink.write(`${drawn ? "" : HIDE}${CLEAR}${frame(step++, wordsAt(elapsed, label, what), d.depth, d.glyphs, elapsed < LATE_MS)}`);
      drawn = true;
    };
    const restore = (): void => { if (drawn) d.sink.write(`${CLEAR}${SHOW}`); drawn = false; };
    const onExit = (): void => restore();
    const onSigint = (): void => { restore(); proc.exit(130); };
    proc.once("exit", onExit);
    proc.once("SIGINT", onSigint);
    let timer: ReturnType<typeof setInterval> | undefined;
    let first: ReturnType<typeof setTimeout> | undefined;
    const begin = (): void => { draw(); timer = setInterval(draw, TICK_MS); timer.unref(); };
    if (opts?.still === true) { draw(); } else { first = setTimeout(begin, SHOW_MS); first.unref(); }
    return () => {
      if (ended) return;
      ended = true;
      if (first !== undefined) clearTimeout(first);
      if (timer !== undefined) clearInterval(timer);
      restore();
      proc.off("exit", onExit);
      proc.off("SIGINT", onSigint);
    };
  };
  return {
    redraws,
    start,
    async during(label, job, what, opts) {
      const end = start(label, what, opts);
      try {
        return await job();
      } finally {
        end();
      }
    },
  };
}

/** The waiter of this process: draws on stdout only when it is a terminal with colour. */
export function terminalWaiter(noWait = false): Waiter {
  const out = process.stdout;
  const tty = out.isTTY === true;
  return waiter({ isTTY: tty, depth: tty ? (out.getColorDepth() as Depth) : 1, env: process.env, noWait, sink: out, glyphs: glyphs(process.platform, process.env) });
}
