// Headquarters level: every section as a panel. Drag a panel by its grip, or move it with the
// buttons (keyboard); the order is saved at once. Our own small code, no drag library (#68).
import { ArrowDown, ArrowUp, GripVertical, RotateCcw } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { useLayout } from "../hooks/useLayout.ts";
import type { T } from "../lib/i18n.ts";
import { WIDE, moveTo } from "../lib/layout.ts";
import type { PanelId } from "../lib/layout.ts";

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const icon = "rounded-sm p-1 text-stone transition-transform hover:text-ink active:scale-[0.97] disabled:opacity-40";

export function Board({ panels, t }: { panels: Record<PanelId, ReactNode>; t: T }) {
  const [order, setOrder, reset] = useLayout();
  const [dragging, setDragging] = useState<PanelId>();
  const refs = useRef(new Map<PanelId, HTMLElement>());
  const last = useRef(new Map<PanelId, DOMRect>());

  // FLIP: each panel glides from where it was to where it is now (transform only).
  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [id, el] of refs.current) {
      const now = el.getBoundingClientRect();
      const before = last.current.get(id);
      last.current.set(id, now);
      if (still || !before || id === dragging) continue;
      const dx = before.left - now.left;
      const dy = before.top - now.top;
      if (dx !== 0 || dy !== 0) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: EASE });
    }
  }, [order, dragging]);

  const onDown = (e: PointerEvent<HTMLButtonElement>, id: PanelId) => {
    if (dragging || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(id);
  };
  const onMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-panel]")?.dataset["panel"];
    const target = order.find((p) => p === over);
    if (target && target !== dragging) setOrder(moveTo(order, dragging, order.indexOf(target)));
  };
  const onUp = () => setDragging(undefined);

  return (
    <div className="py-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-semibold">{t("level.hq")}</h1>
        <p className="text-sm text-stone">{t("board.hint")}</p>
        <button type="button" onClick={reset} className="ms-auto flex items-center gap-1.5 rounded-md border border-strong px-3 py-1.5 text-sm transition-transform active:scale-[0.97]">
          <RotateCcw size={14} aria-hidden />{t("board.reset")}
        </button>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {order.map((id, i) => (
          <article key={id} data-panel={id} aria-label={t(`panel.${id}`)}
            ref={(el) => { if (el) refs.current.set(id, el); else refs.current.delete(id); }}
            className={`min-w-0 rounded-lg border bg-paper px-4 pb-2 ${WIDE.has(id) ? "lg:col-span-2" : ""} ${dragging === id ? "border-dashed border-ink opacity-70" : "border-hairline"}`}>
            <div className="-mx-2 flex items-center gap-1 border-b border-hairline py-1.5">
              <button type="button" aria-label={t("board.drag", { name: t(`panel.${id}`) })} onPointerDown={(e) => onDown(e, id)} onPointerMove={onMove}
                onPointerUp={onUp} onPointerCancel={onUp} className={`${icon} cursor-grab touch-none active:cursor-grabbing`}>
                <GripVertical size={16} aria-hidden />
              </button>
              <span className="text-xs text-stone">{t(`panel.${id}`)}</span>
              <button type="button" className={`${icon} ms-auto`} disabled={i === 0} aria-label={t("board.earlier")} onClick={() => setOrder(moveTo(order, id, i - 1))}><ArrowUp size={16} aria-hidden /></button>
              <button type="button" className={icon} disabled={i === order.length - 1} aria-label={t("board.later")} onClick={() => setOrder(moveTo(order, id, i + 1))}><ArrowDown size={16} aria-hidden /></button>
            </div>
            <div className="max-h-[36rem] overflow-y-auto">{panels[id]}</div>
          </article>
        ))}
      </div>
    </div>
  );
}
