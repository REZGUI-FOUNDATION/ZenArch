// The Calendar view of the Tasks tab (P3-020, board answer Q3): one month in place of the board. Each day
// lists the coming runs of the recurring tasks (computed by the server, never stored) and how many tasks
// were created that day. Titles are the human's text: React shows them escaped.
import { useEffect, useState } from "react";
import { fetchRuns, leadingBlanks, monthDays, monthSpan } from "../lib/calendar.ts";
import type { Run } from "../lib/calendar.ts";
import type { Lang, T } from "../lib/i18n.ts";
import type { TaskCard } from "../lib/tasks.ts";

export function TaskCalendar({ t, lang, tasks, version }: { t: T; lang: Lang; tasks: TaskCard[]; version: string }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [runs, setRuns] = useState<Run[]>();
  useEffect(() => {
    const { from, to } = monthSpan(month.y, month.m);
    setRuns(undefined);
    void fetchRuns(from, to).then((v) => setRuns(v ?? []));
  }, [month, version]);
  const { from } = monthSpan(month.y, month.m);
  const days = monthDays(month.y, month.m, runs ?? [], tasks);
  const shift = (n: number): void => { const d = new Date(month.y, month.m + n, 1); setMonth({ y: d.getFullYear(), m: d.getMonth() }); };
  const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" });
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang, { weekday: "short" }).format(new Date(2024, 0, 1 + i)));
  return (
    <section aria-labelledby="cal-title" className="mt-6">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => shift(-1)} className="rounded border border-strong px-2 py-1 text-sm">{t("tasks.cal.prev")}</button>
        <h2 id="cal-title" className="min-w-40 text-center font-semibold">{new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" }).format(from)}</h2>
        <button type="button" onClick={() => shift(1)} className="rounded border border-strong px-2 py-1 text-sm">{t("tasks.cal.next")}</button>
      </div>
      <p className="mt-2 text-xs text-stone">{t("tasks.cal.hint")}</p>
      <ol className="mt-3 grid grid-cols-7 gap-1 text-xs">
        {weekdays.map((w) => <li key={w} aria-hidden="true" className="text-center text-stone">{w}</li>)}
        {Array.from({ length: leadingBlanks(from) }, (_, i) => <li key={`b${i}`} aria-hidden="true" />)}
        {days.map((d) => (
          <li key={d.key} className="min-h-20 min-w-0 rounded bg-sunken p-1">
            <p className="font-semibold">{d.date}</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {d.runs.slice(0, 3).map((r) => <li key={r.at + r.id} className="break-words"><span className="text-stone">{time.format(new Date(r.at))}</span> <bdi>{r.title}</bdi></li>)}
              {d.runs.length > 3 && <li className="text-stone">{t("tasks.cal.more", { n: String(d.runs.length - 3) })}</li>}
            </ul>
            {d.created.length > 0 && <p className="mt-1 text-stone">{t("tasks.cal.created", { n: String(d.created.length) })}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
