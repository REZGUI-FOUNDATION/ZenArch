// The command map (#88, mockup v3): your assistant in the centre, hubs per project or company, and each
// session or agent drawn as the ZenArch mark in its status colour with a small badge (board decision 3:
// circles, never the arc, on small badges). Scroll to zoom, drag to move, +/- and fit; keys + - 0.
import { Maximize2, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { Key, T } from "../lib/i18n.ts";
import { NO_HUB, layout } from "../lib/map.ts";
import type { Kind, Row } from "../lib/rows.ts";
import { Mark } from "./Mark.tsx";
import type { Tint } from "./Mark.tsx";

type Box = [number, number, number, number];
const TINT: Record<Kind, Tint> = { needs: "torii", working: "moss", stuck: "ochre", idle: "stone" };
const WORD: Record<Kind, Key> = { needs: "state.needs", working: "state.working", stuck: "state.stuck", idle: "state.idle" };

/** The small status badge: shape and colour together, so colour never comes alone. */
export function Badge({ kind }: { kind: Kind }) {
  switch (kind) {
    case "needs": return <g><circle r="5.6" fill="none" className="stroke-torii" strokeWidth="1" /><circle r="3.6" className="fill-torii" /></g>;
    case "working": return <circle r="3.6" className="fill-moss" />;
    case "stuck": return <path d="M0-4.4 4.6 3.6H-4.6Z" className="fill-ochre" />;
    case "idle": return <circle r="3.2" fill="none" className="stroke-stone" strokeWidth="1.4" />;
  }
}

export function CommandMap({ rows, t, onAssistant }: { rows: Row[]; t: T; onAssistant: () => void }) {
  const m = useMemo(() => layout(rows), [rows]);
  const fit: Box = [m.box.x, m.box.y, m.box.w, m.box.h];
  const [vb, setVb] = useState<Box>();
  const view = vb ?? fit; // follows the data until the user moves the map
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vb: Box; moved: boolean }>(undefined);
  const viewRef = useRef(view);
  viewRef.current = view;

  const zoom = (k: number, px?: number, py?: number) => {
    const [x, y, w, h] = viewRef.current;
    const cx = px ?? x + w / 2;
    const cy = py ?? y + h / 2;
    setVb([cx - (cx - x) * k, cy - (cy - y) * k, w * k, h * k]);
  };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const [x, y, w, h] = viewRef.current;
      zoom(e.deltaY > 0 ? 1.1 : 0.9, x + ((e.clientX - r.left) / r.width) * w, y + ((e.clientY - r.top) / r.height) * h);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, vb: viewRef.current, moved: false };
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
    d.moved = true;
    const r = e.currentTarget.getBoundingClientRect();
    setVb([d.vb[0] - ((e.clientX - d.x) / r.width) * d.vb[2], d.vb[1] - ((e.clientY - d.y) / r.height) * d.vb[3], d.vb[2], d.vb[3]]);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "+" || e.key === "=") zoom(0.8);
    else if (e.key === "-") zoom(1.25);
    else if (e.key === "0") setVb(undefined);
    else return;
    e.preventDefault();
  };
  const hub = new Map(m.hubs.map((h) => [h.key, h]));
  const btn = "grid size-8 place-items-center rounded-md border border-hairline bg-raised text-stone hover:text-ink active:scale-[0.97]";
  return (
    <section aria-labelledby="map-title" className="overflow-hidden rounded-xl border border-hairline bg-raised">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-4 py-3">
        <h2 id="map-title" className="font-semibold">{t("map.title")}</h2>
        <p className="text-xs text-stone">{t("map.help", { n: rows.length })}</p>
      </header>
      <div className="relative bg-[radial-gradient(var(--hairline)_1px,transparent_1px)] [background-size:22px_22px]" onKeyDown={keys}>
        <svg ref={svg} viewBox={view.join(" ")} className="block h-72 w-full sm:h-[30rem] cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = undefined; }} role="group" aria-label={t("map.title")}>
          <defs>
            <radialGradient id="map-halo"><stop offset="0" stopColor="var(--torii)" stopOpacity=".22" /><stop offset="1" stopColor="var(--torii)" stopOpacity="0" /></radialGradient>
          </defs>
          {m.hubs.map((h) => <path key={h.key} d={`M0 0Q${h.x / 2} ${h.y / 2 - 30} ${h.x} ${h.y}`} fill="none" className="stroke-strong" strokeOpacity=".55" strokeWidth="1.2" />)}
          {m.nodes.map((n) => {
            const h = hub.get(n.hub);
            const hot = n.kind === "needs";
            return (
              <g key={n.key}>
                {h && <line x1={h.x} y1={h.y} x2={n.x} y2={n.y} className={hot ? "stroke-torii" : "stroke-hairline"} strokeWidth={hot ? 1.5 : 1} strokeDasharray={hot ? "4 4" : undefined} />}
                {hot && <path d={`M0 0Q${n.x / 2} ${n.y / 2 - 40} ${n.x} ${n.y}`} fill="none" className="stroke-torii" strokeOpacity=".5" />}
              </g>
            );
          })}
          {m.hubs.map((h) => (
            <g key={h.key} transform={`translate(${h.x} ${h.y})`}>
              <circle r="14" className="fill-sunken stroke-strong" /><circle r="4" className="fill-stone" />
              <text y="30" textAnchor="middle" fontSize="12" fontWeight="600" className="fill-ink">{h.key === NO_HUB ? t("map.noHub") : h.label}</text>
            </g>
          ))}
          {m.nodes.map((n) => (
            <g key={n.key} transform={`translate(${n.x} ${n.y})`}>
              <title>{`${n.label} · ${t(WORD[n.kind])}`}</title>
              {n.kind === "needs" && <circle r="16" fill="none" className="map-pulse stroke-torii" strokeWidth="1.5" />}
              <circle r="17" className={`fill-raised stroke-${TINT[n.kind]}`} strokeOpacity=".5" />
              <g transform="translate(-11 -12)" className={n.kind === "working" ? "map-breathe" : undefined}><Mark size={22} tint={TINT[n.kind]} /></g>
              <g transform="translate(13 -12)"><circle r="6.5" className="fill-raised stroke-hairline" /><Badge kind={n.kind} /></g>
              <text y="31" textAnchor="middle" fontSize="11.5" className="fill-stone">{n.label}</text>
            </g>
          ))}
          <g className="cursor-pointer" role="button" tabIndex={0} aria-label={`${t("map.assistant")}: ${t("map.open")}`}
            onClick={onAssistant} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAssistant(); } }}>
            <circle r="70" fill="url(#map-halo)" />
            <circle r="44" className="fill-raised stroke-torii" strokeOpacity=".6" strokeWidth="1.5" />
            <circle r="52" fill="none" className="stroke-hairline" strokeDasharray="2 5" />
            <g transform="translate(-26 -28)"><Mark size={52} /></g>
            <text y="70" textAnchor="middle" fontSize="12.5" fontWeight="600" className="fill-ink">{t("map.assistant")}</text>
            <text y="86" textAnchor="middle" fontSize="11" className="fill-stone">{t("map.open")}</text>
          </g>
        </svg>
        <div className="absolute end-3 top-3 flex flex-col gap-1">
          <button type="button" className={btn} onClick={() => zoom(0.8)} aria-label={t("map.zoomIn")} title={t("map.zoomIn")}><Plus size={14} aria-hidden /></button>
          <button type="button" className={btn} onClick={() => zoom(1.25)} aria-label={t("map.zoomOut")} title={t("map.zoomOut")}><Minus size={14} aria-hidden /></button>
          <button type="button" className={btn} onClick={() => setVb(undefined)} aria-label={t("map.fit")} title={t("map.fit")}><Maximize2 size={14} aria-hidden /></button>
        </div>
        {m.more > 0 && <p className="absolute start-3 top-3 rounded-full border border-hairline bg-raised px-2 py-0.5 text-xs text-stone">{t("map.more", { n: m.more })}</p>}
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline px-4 py-2 text-xs text-stone">
        {(["needs", "working", "stuck", "idle"] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5"><svg viewBox="-7 -7 14 14" width="12" height="12" aria-hidden><Badge kind={k} /></svg>{t(WORD[k])}</span>
        ))}
        <span>{t("map.legendNote")}</span>
      </footer>
    </section>
  );
}
