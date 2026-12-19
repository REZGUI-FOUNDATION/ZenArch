// The plan board (P7-095, design P7-090): cards in stages, one SVG layer of arrows from each `after` to its step, and the
// person's actions: accept, stop, the answers of a paused plan, and the small edits (a card to another stage, a new
// step). Not a node editor: an edit changes `after` or adds a step, and goes through POST /api/plan/change. Arrows are
// measured again when the board or a card changes size; nothing animates layout (only opacity and transform).
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleDashed, GripVertical, OctagonX, Play, Plus, ScanSearch, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Key, T } from "../lib/i18n.ts";
import { addStep, arrows, canAccept, canStop, CHECKS, doneCount, editable, ended, MAX_STEPS, moveToStage, ROLES, stagesOf, statusOf, toDoc, verdictSteps, writePlan } from "../lib/plan-board.ts";
import type { Box, CheckKind, PlanStep, PlanView, Role, Status, StepView, Wrote } from "../lib/plan-board.ts";
import { whyWords } from "../lib/why.ts";
import { Dialog } from "./Dialog.tsx";

const press = "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]";
const btn = `inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-strong px-3 text-sm hover:border-ink disabled:opacity-50 ${press}`;
const ICON: Record<Status, LucideIcon> = { waiting: CircleDashed, running: Play, checking: ScanSearch, done: CircleCheck, failed: CircleAlert, sentBack: Undo2, stopped: OctagonX };
const TONE: Record<Status, string> = { waiting: "text-stone", running: "text-ai", checking: "text-ai", done: "text-moss", failed: "text-torii", sentBack: "text-ochre", stopped: "text-stone" };

interface CardProps { step: StepView; plan: PlanView; t: T; lang: string; stage: number; stages: number; busy: boolean; dragging: boolean;
  onMove: (id: string, stage: number) => void; onDrag: (id: string | undefined) => void; onAnswer: (answer: "pass" | "fail", step: string) => void; reg: (id: string, el: HTMLElement | null) => void }

function who(s: StepView, t: T): string {
  if (s.agent !== undefined) return s.agent;
  return s.who.id !== undefined ? s.who.id : t(`plan.who.${s.who.kind}` as Key);
}

function Card({ step, plan, t, stage, stages, busy, dragging, onMove, onDrag, onAnswer, reg }: CardProps) {
  const status = statusOf(step);
  const Icon = ICON[status];
  const free = editable(plan, step);
  const verdict = step.check.kind === "human" && step.state === "checking" && !busy;
  return (
    <li ref={(el) => reg(step.id, el)} data-step={step.id} draggable={free && !busy}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", step.id); e.dataTransfer.effectAllowed = "move"; onDrag(step.id); }} onDragEnd={() => onDrag(undefined)}
      className={`plan-card relative z-10 w-60 max-w-full rounded-lg border bg-paper p-3 text-sm ${status === "failed" ? "border-torii" : "border-hairline"} ${dragging ? "opacity-50" : ""} ${free ? "cursor-grab" : ""}`}>
      <div className="flex items-start gap-1.5">
        {free && <GripVertical size={14} aria-hidden className="mt-0.5 shrink-0 text-stone" />}
        <p className="min-w-0 flex-1 break-words font-semibold"><bdi>{step.title}</bdi></p>
      </div>
      <p className="mt-1 text-xs text-stone">{t(`plan.role.${step.role}` as Key)} · <bdi>{who(step, t)}</bdi></p>
      <p className="mt-0.5 text-xs text-stone">{t("plan.checkedBy", { how: t(`plan.checkBy.${step.check.kind}` as Key) })}</p>
      <p className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${TONE[status]}`}>
        <Icon size={14} aria-hidden />{t(`plan.step.state.${status}` as Key)}
        {step.attempt !== undefined && step.attempt > 1 && <span className="font-normal text-stone">· {t("plan.attempt", { n: step.attempt })}</span>}
      </p>
      {step.sentBack !== undefined && status === "sentBack" && <p className="mt-1 break-words text-xs text-stone">{t("plan.sentBack", { why: step.sentBack })}</p>}
      {step.reason !== undefined && status === "failed" && <p className="mt-1 break-words text-xs text-stone"><bdi>{step.reason}</bdi></p>}
      {verdict && (
        <div className="mt-2 flex flex-col gap-1.5" role="group" aria-label={t("plan.verdict")}>
          <p className="text-xs">{t("plan.verdict")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => onAnswer("pass", step.id)} className={`${btn} min-h-9 px-2 text-xs`}>{t("plan.answer.pass")}</button>
            <button type="button" onClick={() => onAnswer("fail", step.id)} className={`${btn} min-h-9 px-2 text-xs`}>{t("plan.answer.fail")}</button>
          </div>
        </div>
      )}
      {free && !busy && (
        <div className="mt-2 flex gap-1.5">
          <button type="button" disabled={stage === 0} onClick={() => onMove(step.id, stage - 1)} title={t("plan.earlier")} aria-label={t("plan.earlier")} className={`grid size-9 place-items-center rounded-md border border-strong hover:border-ink disabled:opacity-40 ${press}`}><ChevronLeft size={16} aria-hidden className="rtl:rotate-180" /></button>
          <button type="button" disabled={stage >= stages} onClick={() => onMove(step.id, stage + 1)} title={t("plan.later")} aria-label={t("plan.later")} className={`grid size-9 place-items-center rounded-md border border-strong hover:border-ink disabled:opacity-40 ${press}`}><ChevronRight size={16} aria-hidden className="rtl:rotate-180" /></button>
        </div>
      )}
    </li>
  );
}

function AddForm({ t, onAdd, onClose }: { t: T; onAdd: (title: string, role: Role, check: CheckKind) => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [role, setRole] = useState<Role>("other");
  const [check, setCheck] = useState<CheckKind>("review");
  const field = "mt-1 block w-full min-w-0 rounded-md border border-strong bg-paper px-2 py-1.5 text-sm";
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (title.trim() !== "") onAdd(title, role, check); }} className="flex w-60 max-w-full flex-col gap-2 rounded-lg border border-hairline bg-raised p-3 text-xs">
      <label className="text-stone">{t("plan.add.title")}<input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} dir="auto" className={field} /></label>
      <label className="text-stone">{t("plan.add.role")}<select value={role} onChange={(e) => setRole(e.target.value as Role)} className={field}>{ROLES.map((r) => <option key={r} value={r}>{t(`plan.role.${r}` as Key)}</option>)}</select></label>
      <label className="text-stone">{t("plan.add.check")}<select value={check} onChange={(e) => setCheck(e.target.value as CheckKind)} className={field}>{CHECKS.map((c) => <option key={c} value={c}>{t(`plan.check.${c}` as Key)}</option>)}</select></label>
      <div className="flex gap-2">
        <button type="submit" disabled={title.trim() === ""} className={`${btn} border-ink bg-ink text-paper`}>{t("plan.add.do")}</button>
        <button type="button" onClick={onClose} className={btn}>{t("plan.cancel")}</button>
      </div>
    </form>
  );
}

export function PlanBoard({ plan, t, lang, onPlan }: { plan: PlanView; t: T; lang: string; onPlan: (p: PlanView) => void }) {
  const rtl = lang === "ar";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<string>();
  const [over, setOver] = useState<number>();
  const [confirm, setConfirm] = useState<{ doc: ReturnType<typeof toDoc>; changes: string[] }>();
  const inner = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const [boxes, setBoxes] = useState<ReadonlyMap<string, Box>>(new Map());
  const stages = useMemo(() => stagesOf(plan.steps), [plan.steps]);
  const byId = useMemo(() => new Map(plan.steps.map((s) => [s.id, s])), [plan.steps]);
  const reg = useCallback((id: string, el: HTMLElement | null) => { if (el === null) cards.current.delete(id); else cards.current.set(id, el); }, []);

  // One measuring pass: the card rectangles relative to the layer. Run after layout and whenever the board or a card is resized.
  const frame = useRef(0);
  const measure = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const root = inner.current?.getBoundingClientRect();
      if (root === undefined) return;
      const next = new Map<string, Box>();
      for (const [id, el] of cards.current) { const r = el.getBoundingClientRect(); next.set(id, { x: r.left - root.left, y: r.top - root.top, w: r.width, h: r.height }); }
      setBoxes((old) => (same(old, next) ? old : next));
    });
  }, []);
  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (inner.current) ro.observe(inner.current);
    for (const el of cards.current.values()) ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); };
  }, [measure, plan.steps, adding, rtl]);

  const lines = useMemo(() => arrows(plan.steps, boxes, rtl), [plan.steps, boxes, rtl]);
  const send = async (path: "accept" | "change" | "stop" | "answer", body: Record<string, unknown>): Promise<Wrote> => {
    setBusy(true);
    setError(undefined);
    const r = await writePlan(path, { planId: plan.id, ...body });
    setBusy(false);
    if (r.ok) { if (r.plan !== undefined) onPlan(r.plan); }
    else if (r.needsConfirm === undefined) setError(t("plan.failed", { why: r.why === undefined ? t("plan.offline") : whyWords(r.why, t) }));
    return r;
  };
  const change = async (steps: readonly PlanStep[], confirmed = false): Promise<void> => {
    const doc = toDoc({ goal: plan.goal, steps });
    const r = await send("change", { plan: doc, ...(confirmed ? { confirm: true } : {}) });
    if (!r.ok && r.needsConfirm !== undefined) setConfirm({ doc, changes: r.needsConfirm.changes });
  };
  const move = (id: string, stage: number): void => {
    setOver(undefined);
    setDragId(undefined);
    const next = moveToStage(plan.steps, id, stage);
    if (next !== undefined) void change(next);
  };
  const add = (title: string, role: Role, check: CheckKind): void => {
    const next = addStep(plan.steps, { title, role, check });
    if (next === undefined) return;
    setAdding(false);
    void change(next);
  };
  const open = canAccept(plan);
  const canEdit = !busy && plan.steps.some((s) => editable(plan, s));
  const askUser = plan.state === "paused" ? plan.pause : undefined;
  const full = plan.steps.length >= MAX_STEPS;
  const drop = (n: number) => ({
    onDragOver: (e: React.DragEvent) => { if (dragId !== undefined) { e.preventDefault(); setOver(n); } },
    onDragLeave: () => setOver((o) => (o === n ? undefined : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain") || dragId; if (id) move(id, n); },
  });
  return (
    <section aria-label={t("plan.board", { goal: plan.goal })} className="min-w-0">
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-lg font-semibold"><bdi>{plan.title !== "" ? plan.title : plan.goal}</bdi></h2>
          <p className="mt-0.5 text-sm text-stone">{t(`plan.state.${plan.state}` as Key)} · {t("plan.list.steps", { done: doneCount(plan), n: plan.steps.length })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open && <button type="button" disabled={busy} onClick={() => void send("accept", {})} className={`${btn} border-ink bg-ink font-semibold text-paper`}>{t("plan.accept")}</button>}
          {canStop(plan) && <button type="button" disabled={busy} onClick={() => void send("stop", {})} className={btn}>{t("plan.stop")}</button>}
        </div>
      </header>
      {open && <p className="mt-1 text-xs text-stone">{t("plan.accept.note")}</p>}
      {askUser !== undefined && (
        <div role="group" aria-label={t(askUser.code === "ZEN-PLAN-03" ? "plan.paused.03" : "plan.paused.02")} className="mt-3 rounded-md border border-ochre px-3 py-2 text-sm">
          <p>{t(askUser.code === "ZEN-PLAN-03" ? "plan.paused.03" : "plan.paused.02")}{askUser.reason !== "" && <> <bdi className="text-stone">{askUser.reason}</bdi></>}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {askUser.code === "ZEN-PLAN-03"
              ? <button type="button" disabled={busy} onClick={() => void send("answer", { answer: "resume" })} className={btn}>{t("plan.answer.resume")}</button>
              : (["retry", "pass", "fail"] as const).map((a) => <button key={a} type="button" disabled={busy} onClick={() => void send("answer", { answer: a, ...(askUser.step === undefined ? {} : { step: askUser.step }) })} className={btn}>{t(`plan.answer.${a}` as Key)}</button>)}
          </div>
        </div>
      )}
      {error !== undefined && <p role="alert" className="mt-3 rounded-md border border-ochre px-3 py-2 text-sm">{error}</p>}
      {canEdit && <p className="mt-3 text-xs text-stone">{t("plan.edit.hint")}</p>}
      <div className="mt-3 overflow-x-auto pb-2">
        <div ref={inner} className="relative flex w-max min-w-full items-start gap-16 py-1">
          <svg aria-hidden className="pointer-events-none absolute inset-0 z-0 size-full overflow-visible text-stone">
            <defs><marker id="plan-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0.5 7 4 0 7.5z" fill="currentColor" /></marker></defs>
            {lines.map((a) => <path key={`${a.from}>${a.to}`} d={a.d} fill="none" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#plan-arrow)" className={byId.get(a.to)?.state === "waiting" ? "opacity-60" : "text-ink opacity-80"} />)}
          </svg>
          {stages.map((col, i) => (
            <div key={i} {...drop(i)} className={`flex min-h-24 flex-col gap-3 rounded-lg ${over === i ? "outline-2 outline-dashed outline-torii outline-offset-4" : ""}`}>
              <h3 className="text-xs font-semibold text-stone">{t("plan.stage", { n: i + 1 })}</h3>
              <ul className="flex flex-col gap-3">
                {col.map((id) => { const s = byId.get(id); return s === undefined ? null : <Card key={id} step={s} plan={plan} t={t} lang={lang} stage={i} stages={stages.length} busy={busy} dragging={dragId === id} onMove={move} onDrag={setDragId} onAnswer={(a, step) => void send("answer", { answer: a, step })} reg={reg} />; })}
              </ul>
            </div>
          ))}
          {dragId !== undefined && (
            <div {...drop(stages.length)} className={`flex min-h-24 w-60 flex-col items-center justify-center rounded-lg border border-dashed border-strong text-xs text-stone ${over === stages.length ? "outline-2 outline-dashed outline-torii outline-offset-4" : ""}`}>{t("plan.stage.new")}</div>
          )}
          {!ended(plan.state) && (
            <div className="flex flex-col gap-2 pt-5">
              {adding ? <AddForm t={t} onAdd={add} onClose={() => setAdding(false)} /> : (
                <button type="button" disabled={busy || full} onClick={() => setAdding(true)} className={btn}><Plus size={16} aria-hidden />{t("plan.add")}</button>
              )}
              {full && <p className="max-w-60 text-xs text-stone">{t("plan.add.full", { n: MAX_STEPS })}</p>}
            </div>
          )}
        </div>
      </div>
      {verdictSteps(plan).length > 0 && <p className="mt-2 text-xs text-stone">{t("plan.verdict")}</p>}
      {plan.report !== undefined && plan.report !== "" && (
        <details className="mt-4 rounded-md border border-hairline p-3 text-sm" open>
          <summary className="cursor-pointer font-semibold">{t("plan.report")}</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words font-sans" dir="auto">{plan.report}</pre>
        </details>
      )}
      {confirm !== undefined && (
        <Dialog title={t("plan.confirm.title")} closeLabel={t("plan.cancel")} onClose={() => setConfirm(undefined)}>
          <p className="text-sm">{t("plan.confirm.lead")}</p>
          {confirm.changes.length === 0 ? <p className="mt-2 text-sm text-stone">{t("plan.confirm.none")}</p> : <ul className="mt-2 list-disc ps-5 text-sm">{confirm.changes.map((c, i) => <li key={i} className="break-words"><bdi>{c}</bdi></li>)}</ul>}
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={() => { const doc = confirm.doc; setConfirm(undefined); void change(doc.steps, true); }} className={`${btn} border-ink bg-ink font-semibold text-paper`}>{t("plan.confirm.do")}</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

const same = (a: ReadonlyMap<string, Box>, b: ReadonlyMap<string, Box>): boolean =>
  a.size === b.size && [...b].every(([k, v]) => { const o = a.get(k); return o !== undefined && Math.abs(o.x - v.x) < 0.5 && Math.abs(o.y - v.y) < 0.5 && Math.abs(o.w - v.w) < 0.5 && Math.abs(o.h - v.h) < 0.5; });
