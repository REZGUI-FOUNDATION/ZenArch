// "Add a task" in the Tasks tab (P6-083): a button, then a short form (title, optional goal). The task goes to the
// Inbox column through POST /api/tasks, which checks it and audits it as the human. A failure says so and keeps
// what was typed. Focus goes to the title when the form opens and back to the button when it closes.
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { T } from "../lib/i18n.ts";
import { addTask } from "../lib/tasks.ts";

export function AddTask({ t, onAdded }: { t: T; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [why, setWhy] = useState<string>();
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) field.current?.focus();
    else if (was.current) button.current?.focus();
    was.current = open;
  }, [open]);
  const close = () => { setOpen(false); setWhy(undefined); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim() === "" || busy) return;
    setBusy(true);
    const r = await addTask(title, goal);
    setBusy(false);
    if (!r.ok) return setWhy(r.why);
    setTitle(""); setGoal(""); close(); onAdded();
  };
  if (!open) {
    return <button ref={button} type="button" onClick={() => setOpen(true)} className="flex min-h-10 items-center gap-2 rounded-md border border-strong px-3 text-sm hover:border-ink"><Plus size={16} aria-hidden />{t("tasks.add")}</button>;
  }
  return (
    <form onSubmit={(e) => void submit(e)} onKeyDown={(e) => { if (e.key === "Escape") close(); }} className="mt-3 flex max-w-xl flex-col gap-2 rounded-md border border-hairline bg-raised p-3">
      <label className="flex flex-col gap-1 text-sm">{t("tasks.add.title")}
        <input ref={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required className="min-h-10 rounded border border-strong bg-paper px-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">{t("tasks.add.goal")}
        <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={3} maxLength={16384} className="rounded border border-strong bg-paper px-2 py-1" />
      </label>
      {why !== undefined && <p role="alert" className="text-sm text-torii">{t("tasks.add.failed", { why })}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || title.trim() === ""} className="min-h-10 rounded-md border-2 border-ink bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50">{t("tasks.add.save")}</button>
        <button type="button" onClick={close} className="min-h-10 rounded-md border border-strong px-3 text-sm hover:border-ink">{t("tasks.add.cancel")}</button>
      </div>
    </form>
  );
}
