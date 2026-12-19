// The Tasks tab (P3-019): ZenArch's own tasks as a Kanban, six columns, cancelled hidden (board answer Q3).
// A Calendar switch at the top shows the month in place of the board (P3-020).
// Task text is the human's text: React shows it escaped. A move goes to the server, which audits it.
import { useCallback, useEffect, useState } from "react";
import type { Lang, T } from "../lib/i18n.ts";
import { COLUMNS, columnsOf, fetchTasks, folderName, moveTask } from "../lib/tasks.ts";
import type { TaskCard, TaskStatus } from "../lib/tasks.ts";
import { AddTask } from "./AddTask.tsx";
import { ReceiptPanel } from "./ReceiptPanel.tsx";
import { TaskCalendar } from "./TaskCalendar.tsx";
import { ReplayButton } from "./Timeline.tsx";
import { Reading } from "./WaitingMark.tsx";
import { whyWords } from "../lib/why.ts";

const MOVES: TaskStatus[] = [...COLUMNS, "cancelled"];

function Card({ task, t, lang, onMove }: { task: TaskCard; t: T; lang: Lang; onMove: (status: TaskStatus) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-md border border-hairline bg-paper p-3 text-sm">
      <p className="font-semibold break-words"><bdi>{task.title}</bdi></p>
      <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-stone">
        {task.project !== undefined && <bdi>{folderName(task.project)}</bdi>}
        {task.assignee?.kind === "human" && <span>{t("tasks.you")}</span>}
        {task.assignee?.kind === "lead" && <bdi>{task.assignee.agent}</bdi>}
        {task.recurring !== undefined && <span>{t("tasks.recurring")}</span>}
      </p>
      {task.noEvidence === true && <p className="mt-1 text-xs">{t("tasks.noEvidence")}</p>}
      <div className="mt-1 -ms-2"><ReplayButton subject={{ task: task.id }} t={t} lang={lang} text /></div>
      {(task.status === "review" || task.status === "done") && (
        <details className="mt-2 text-xs" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
          <summary className="cursor-pointer text-stone">{t("receipt.title")}</summary>
          {open && <ReceiptPanel task={task.id} t={t} lang={lang} />}
        </details>
      )}
      <label className="mt-2 flex flex-col gap-1 text-xs text-stone">
        {t("tasks.move")}
        <select value={task.status} onChange={(e) => onMove(e.target.value as TaskStatus)} className="w-full min-w-0 rounded border border-strong bg-paper px-1 py-0.5 text-xs text-ink">
          {MOVES.map((s) => <option key={s} value={s}>{t(`tasks.col.${s}`)}</option>)}
        </select>
      </label>
    </li>
  );
}

export function Tasks({ t, lang, version }: { t: T; lang: Lang; version: string }) {
  const [view, setView] = useState<"board" | "calendar">("board");
  const [tasks, setTasks] = useState<TaskCard[]>();
  const [error, setError] = useState<string>();
  const load = useCallback(() => void fetchTasks().then((v) => { if (v !== undefined) setTasks(v); }), []);
  useEffect(load, [load, version]);
  const move = async (id: string, status: TaskStatus): Promise<void> => {
    const r = await moveTask(id, status);
    setError(r.ok ? undefined : t("tasks.moveFailed", { why: r.why === undefined ? t("tasks.offline") : whyWords(r.why, t) }));
    load();
  };
  const cols = columnsOf(tasks ?? []);
  return (
    <section aria-labelledby="tasks-title" className="py-6">
      <h1 id="tasks-title" className="text-2xl font-semibold">{t("tab.tasks")}</h1>
      <div className="mt-3"><AddTask t={t} onAdded={load} /></div>
      {tasks === undefined && <Reading t={t} label={t("wait.read")} className="mt-3" />}
      {tasks !== undefined && tasks.length === 0 && <p className="mt-3 text-stone">{t("tasks.none")}</p>}
      {error !== undefined && <p role="alert" className="mt-3 text-sm text-torii">{error}</p>}
      <div role="group" aria-label={t("tasks.view")} className="mt-3 flex gap-2 text-sm">
        {(["board", "calendar"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded border px-3 py-1 ${view === v ? "border-ink font-semibold" : "border-strong text-stone"}`}>{t(`tasks.view.${v}`)}</button>
        ))}
      </div>
      {view === "calendar" && <TaskCalendar t={t} lang={lang} tasks={tasks ?? []} version={version} />}
      {view === "board" && <div className="mt-6 grid gap-4 pb-2 sm:auto-cols-[minmax(15rem,1fr)] sm:grid-flow-col sm:overflow-x-auto sm:overscroll-x-contain">
        {COLUMNS.map((c) => (
          <section key={c} aria-labelledby={`col-${c}`} className="rounded-md bg-sunken p-3">
            <h2 id={`col-${c}`} className="flex items-baseline gap-2 text-sm font-semibold">{t(`tasks.col.${c}`)}<span className="font-normal text-stone">{cols[c].length}</span></h2>
            <ul className="mt-2 flex flex-col gap-2">
              {cols[c].map((task) => <Card key={task.id} task={task} t={t} lang={lang} onMove={(s) => void move(task.id, s)} />)}
            </ul>
          </section>
        ))}
      </div>}
    </section>
  );
}
