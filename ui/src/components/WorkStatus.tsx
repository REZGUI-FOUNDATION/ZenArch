// What headless Claude is doing now (P6-163), under the moving mark: "Claude is reading index.ts", "Claude is running a
// command", and while it thinks a few of our own lines in turn. "No answer after a minute" comes only when nothing at all came
// for a minute; during a long tool it says the task is long instead, and the mark keeps moving. The changing line is hidden
// from a screen reader, which hears one steady sentence per step. Only opacity and a 2 px rise move (styles.css, .work-line).
import { useEffect, useState } from "react";
import type { T } from "../lib/i18n.ts";
import { SHOW_MS } from "../lib/waiting.ts";
import { QUIET_MS, quietKey, TURN_MS, workLine } from "../lib/work-status.ts";
import type { Activity } from "../lib/work-status.ts";
import { MarkDrawing } from "./WaitingMark.tsx";

interface Props { t: T; activity: Activity | undefined; heardAt: number | undefined }

export function WorkStatus({ t, activity, heardAt }: Props) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setShown(true), SHOW_MS); return () => window.clearTimeout(id); }, []);
  // The thinking lines take turns; a new step starts again at "Claude is thinking".
  const thinking = activity === undefined || activity.kind === "thinking";
  // The stream repeats the same step as a sign of life: only a new step starts the turns again.
  const step = JSON.stringify(activity ?? null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    setTurn(0);
    if (!thinking) return;
    const id = window.setInterval(() => setTurn((n) => n + 1), TURN_MS);
    return () => window.clearInterval(id);
  }, [thinking, step]);
  // Quiet: nothing at all came for a minute.
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    setQuiet(false);
    if (heardAt === undefined) return;
    const id = window.setTimeout(() => setQuiet(true), Math.max(0, heardAt + QUIET_MS - Date.now()));
    return () => window.clearTimeout(id);
  }, [heardAt]);

  const line = workLine(activity, turn);
  const steady = workLine(activity, 0);
  if (line === undefined || steady === undefined) return null;
  const late = quiet ? quietKey(activity) : undefined;
  const text = late !== undefined ? t(late) : t(line.key, line.vars);
  return (
    <span role="status" className="inline-flex min-h-6 items-center gap-2">
      {shown && <MarkDrawing size={22} still={late === "wait.late"} />}
      {shown && <span key={text} aria-hidden className="work-line inline-block text-sm text-stone" dir="auto">{text}</span>}
      <span className="sr-only">{late !== undefined ? t(late) : t(steady.key, steady.vars)}</span>
    </span>
  );
}
