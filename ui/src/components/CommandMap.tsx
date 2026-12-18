// The network map (#88, P1-050): ZenArch in the centre, each connected tool a node on the first ring, linked
// only to the centre (AGENTS.md rule 14). Each session or agent is drawn as the ZenArch mark in its status
// colour with a small badge (board decision 3: circles, never the arc, on small badges). Scroll to zoom, drag to move, +/- and fit; keys + - 0.
// P1-076: each tool hub has a +/- toggle that shows or hides what is under it. Board 15/12/2026: many small children sit
// in a sunflower around their parent (lib/sunflower.ts); opening a container blooms its rows out of it.
// P1-078: drag a hub or an agent and the map stretches like rubber, then settles (useElastic).
// Board 14/12/2026: the centre drags too, links are elastic curves, and an open hub shows its agents as plain linked nodes.
// Board 15/12/2026: the centre glows in the overall state (lib/glow.ts), the most urgent wins; the word is in its title and the legend.
// The glow is a tight ring on the edge of the centre circle (board note 15/12/2026), never a wide halo.
// Board 15/12/2026: one node per tool; its containers (each agent company, or each project folder of sessions when there
// are two or more) branch from it with their name, and their rows hang from them. Each tool and container has a +/- toggle.
// P1-073: Shift+drag, right-drag or a two-finger twist turns the map; [ ] turn by 15 degrees; the compass or N goes back to north.
import { Maximize2, Minus, Plus, X } from "lucide-react";
import { ToolsPlus } from "./ToolsPlus.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { duration } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import { notConnected } from "../lib/catalog.ts";
import type { CatalogEntry } from "../lib/catalog.ts";
import { layout, shownWith } from "../lib/map.ts";
import { alertPaths } from "../lib/alert-path.ts";
import { overall } from "../lib/glow.ts";
import type { Glow } from "../lib/glow.ts";
import type { QuotaCell } from "../lib/api.ts";
import { directLinks } from "../lib/direct.ts";
import { isOpen } from "../lib/tree.ts";
import { angleAt, norm, northAt, turn, turnView, turnedBox } from "../lib/rotate.ts";
import { grow, keepLabels, labelY, textBox, unitsPerPixel } from "../lib/legible.ts";
import type { Box } from "../lib/rotate.ts";
import { isLive } from "../lib/contact.ts";
import { COMPANY_TOOL, SESSION_TOOL } from "../lib/rows.ts";
import type { Kind, Row } from "../lib/rows.ts";
import { Mark } from "./Mark.tsx";
import { ProtectionDetail, ProtGlyph } from "./ProtectionBadge.tsx";
import { Dialog } from "./Dialog.tsx";
import { CENTRE, useElastic } from "./useElastic.ts";
import { BEND, curve, middle, side } from "../lib/curve.ts";
import type { Tint } from "./Mark.tsx";

const NONE: ReadonlyMap<string, number> = new Map();
/** A long name cut to `n` characters with an ellipsis; the full name goes in the title. */
export const clip = (s: string, n = 22): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const ADD = "+"; // the `tool` value while the add picker is open (no tool key is "+")
const TINT: Record<Kind, Tint> = { needs: "torii", working: "moss", stuck: "ochre", idle: "stone" };
const WORD: Record<Kind, Key> = { needs: "state.needs", working: "state.working", stuck: "state.stuck", idle: "state.idle" };
/** The glow's colour and word: the row states, plus the blue auto run (board 15/12/2026). */
const GLOW_TINT: Record<Glow, string> = { ...TINT, autorun: "auto" };
const GLOW_WORD: Record<Glow, Key> = { ...WORD, autorun: "state.autorun" };
/** Peak opacity of each centre glow, at the edge of the centre circle: a tight ring (board 15/12/2026), idle barely there. */
const GLOW: Record<Glow, number> = { needs: 0.42, stuck: 0.36, autorun: 0.34, working: 0.3, idle: 0.12 };
/** Outer radius of the glow: it fades out 14 units past the centre circle (r 44), so it hugs the edge, never a wide halo. */
const GLOW_R = 58;
const UNKNOWN: QuotaCell = { recorded: false, why: "" };

/** The small status badge: shape and colour together, so colour never comes alone. */
export function Badge({ kind }: { kind: Kind }) {
  switch (kind) {
    case "needs": return <g><circle r="5.6" fill="none" className="stroke-torii" strokeWidth="1" /><circle r="3.6" className="fill-torii" /></g>;
    case "working": return <circle r="3.6" className="fill-moss" />;
    case "stuck": return <path d="M0-4.4 4.6 3.6H-4.6Z" className="fill-ochre" />;
    case "idle": return <circle r="3.2" fill="none" className="stroke-stone" strokeWidth="1.4" />;
  }
}

/** `direct`: row key to the time the centre last contacted that agent directly (P1-077, lib/direct.ts directFrom). */
/** `autorun`: an auto run is active (P1-089, glow.ts autoRunning). */
export function CommandMap({ rows, catalog = [], contact, direct = NONE, quota = UNKNOWN, autorun = false, now, t, lang, onAssistant }: { rows: Row[]; catalog?: readonly CatalogEntry[]; contact: ReadonlyMap<string, number>; direct?: ReadonlyMap<string, number>; quota?: QuotaCell; autorun?: boolean; now: number; t: T; lang: Lang; onAssistant: () => void }) {
  const glow = overall(rows, quota, now, autorun); // blue only from a recorded auto run (zenarch run start)
  const glowWord = t("map.glow", { state: t(GLOW_WORD[glow]) });
  const faint = useMemo(() => notConnected(catalog, rows), [catalog, rows]);
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map()); // per tool and container, in memory only
  const base = useMemo(() => layout(rows, 30, (k, n) => isOpen(k, n, chosen)), [rows, chosen]); // a closed tool or container keeps no room
  const [rot, setRot] = useState(0); // degrees, clockwise; 0 is north
  const [vb, setVb] = useState<Box>();
  const [tool, setTool] = useState<string>();
  const [prot, setProt] = useState<string>(); // the session node whose protection is explained (P6-151)
  const counts = new Map([...base.hubs.map((h) => [h.key, h.kids] as const), ...base.nodes.flatMap((n) => (n.holds === undefined ? [] : [[n.key, n.holds] as const]))]);
  const open = (key: string) => isOpen(key, counts.get(key) ?? 0, chosen);
  const seen = shownWith(base, open);
  const el = useElastic(base, seen);
  const [hx, hy] = el.centre; // a dropped centre stays put (P1-085): fit still holds it
  const room = { x: Math.min(base.box.x, hx - 120), y: Math.min(base.box.y, hy - 120) };
  const fit = turnedBox({ ...room, w: Math.max(base.box.x + base.box.w, hx + 120) - room.x, h: Math.max(base.box.y + base.box.h, hy + 120) - room.y }, rot);
  const view = vb ?? fit; // follows the data until the user moves the map
  const m = el.shift(base); // the layout with each body where the springs hold it now
  const flip = (key: string) => setChosen(new Map(chosen).set(key, !open(key)));
  const nodeAt = new Map(m.nodes.map((n) => [n.key, n]));
  const shown = m.nodes.filter(seen);
  const paths = alertPaths(m); // P1-086: the links from the centre to each node that needs you or is stuck, in its colour
  // An alerting row glows softly in its colour; so does a closed container that hides one (opacity only, no motion).
  const glows = (n: { key: string; kind: Kind; holds?: number }) => (n.kind === "needs" || n.kind === "stuck") && (n.holds === undefined || !open(n.key))
    ? <circle r="30" fill={`url(#map-node-glow-${n.kind})`} /> : null;
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vb: Box; moved: boolean; spin: boolean }>(undefined);
  const pts = useRef(new Map<number, [number, number]>()); // pointers down, for the two-finger twist
  const viewRef = useRef(view);
  viewRef.current = view;
  const rotRef = useRef(rot);
  rotRef.current = rot;
  const anim = useRef(0);
  const [px, setPx] = useState<[number, number]>([0, 0]); // the panel size in pixels, for the glyph scale (P1-083)
  useEffect(() => {
    const box = svg.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setPx([box.clientWidth, box.clientHeight]));
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  const { glyph: g, text: gt } = grow(unitsPerPixel(view, px[0], px[1])); // nodes and names keep a readable size at the fit zoom
  const sc = `scale(${g})`;
  const RANK: Record<Kind, number> = { needs: 2, stuck: 3, working: 4, idle: 5 };
  // Each glyph's bottom and the gap to its name's baseline, in units at scale 1: hub, container, folder, row.
  const foot = (n?: { holds?: number; folder?: true }): [number, number] => (n === undefined ? [17, 17] : n.folder ? [6.5, 18.5] : n.holds !== undefined ? [14, 15] : [17, 14]);
  const on = (x: number, y: number) => turn(x, y, rot); // labels stay upright, so overlaps are judged on screen axes
  const named = keepLabels([
    ...[...m.hubs, ...shown].map((n) => { const [x, y] = on(n.x, n.y); return { key: `g:${n.key}`, x, y, w: 28 * g, h: 28 * g, rank: 0, solid: true as const }; }),
    ...m.hubs.map((h) => { const [x, y] = on(h.x, h.y); return { ...textBox(h.key, x, y + labelY(...foot(), g, gt), h.key === SESSION_TOOL ? t("map.toolSessions") : h.label.slice(COMPANY_TOOL.length), 12 * gt, 0), solid: true }; }), // a tool name always shows
    ...shown.map((n) => { const [x, y] = on(n.x, n.y); return textBox(n.key, x, y + labelY(...foot(n), g, gt), clip(n.label, 20), 11.5 * gt, n.holds === undefined ? RANK[n.kind] : 1); }),
  ]);
  // A name under its glyph, outside the glyph's scale so it can grow a little more (P1-083).
  const name = (key: string, text: string, at: [number, number], size: number, cls: string) =>
    named.has(key) ? <text y={labelY(...at, g, gt)} textAnchor="middle" fontSize={size * gt} className={cls}>{text}</text> : null;
  const dragged = useRef(false); // the last press moved something, so its click is not a click
  const tap = (f: () => void) => () => { if (!dragged.current) f(); };
  const c = el.end(CENTRE, { x: 0, y: 0 });
  const end = (p: { key: string; x: number; y: number }) => el.end(p.key, p);

  // Turns the content by d degrees; the view turns with it, so the middle of the screen stays put at the same zoom.
  const turnBy = (d: number) => {
    if (!d) return;
    rotRef.current = norm(rotRef.current + d);
    viewRef.current = turnView(viewRef.current, d);
    setRot(rotRef.current);
    setVb(viewRef.current);
  };
  const north = () => {
    cancelAnimationFrame(anim.current);
    const from = rotRef.current;
    if (!from) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { turnBy(-from); return; }
    const t0 = performance.now();
    const step = (at: number) => {
      const left = northAt(from, (at - t0) / 240);
      turnBy(left - rotRef.current);
      if (left !== 0) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };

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
    return () => { el.removeEventListener("wheel", wheel); cancelAnimationFrame(anim.current); };
  }, []);
  const down = (e: PointerEvent<SVGSVGElement>) => {
    cancelAnimationFrame(anim.current);
    dragged.current = false;
    pts.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.current.size > 1) { drag.current = undefined; return; } // two fingers: twist, no pan
    if (e.button !== 0 && e.button !== 2) return;
    drag.current = { x: e.clientX, y: e.clientY, vb: viewRef.current, moved: false, spin: e.shiftKey || e.button === 2 };
  };
  const up = (e: PointerEvent<SVGSVGElement>) => {
    pts.current.delete(e.pointerId);
    if (el.release() || drag.current?.moved) dragged.current = true;
    drag.current = undefined;
  };
  // A plain left press on a hub or node holds it (under reduced motion it pans, like the background).
  const grab = (key: string) => (e: PointerEvent<SVGGElement>) => {
    dragged.current = false;
    if (e.button === 0 && !e.shiftKey && pts.current.size === 0 && el.grab(key, e.clientX, e.clientY)) e.stopPropagation();
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (el.drag(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), viewRef.current, rotRef.current)) {
      if (el.held()) e.currentTarget.setPointerCapture(e.pointerId); // only once it moved, so a plain click still opens the panel
      return;
    }
    const prev = pts.current.get(e.pointerId);
    if (prev) pts.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (prev && pts.current.size === 2) {
      const [ox, oy] = [...pts.current].find(([id]) => id !== e.pointerId)?.[1] ?? prev;
      turnBy(norm(angleAt(ox, oy, e.clientX, e.clientY) - angleAt(ox, oy, prev[0], prev[1])));
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
    d.moved = true;
    const r = e.currentTarget.getBoundingClientRect();
    if (d.spin) { // turn around the middle of the map panel by the angle the pointer swept
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      turnBy(norm(angleAt(cx, cy, e.clientX, e.clientY) - angleAt(cx, cy, d.x, d.y)));
      d.x = e.clientX;
      d.y = e.clientY;
      return;
    }
    setVb([d.vb[0] - ((e.clientX - d.x) / r.width) * d.vb[2], d.vb[1] - ((e.clientY - d.y) / r.height) * d.vb[3], d.vb[2], d.vb[3]]);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "+" || e.key === "=") zoom(0.8);
    else if (e.key === "-") zoom(1.25);
    else if (e.key === "0") setVb(undefined);
    else if (e.key === "[") turnBy(-15);
    else if (e.key === "]") turnBy(15);
    else if (e.key === "n" || e.key === "N") north();
    else return;
    e.preventDefault();
  };
  const panel = m.hubs.find((h) => h.key === tool);
  const adding = tool === ADD && faint.length > 0;
  const pickAdd = () => setTool(tool === ADD ? undefined : ADD);
  const ghostState = (e: CatalogEntry) => (e.status === "planned" ? t("map.ghostPlanned", { n: e.phase }) : t("map.ghostNotConnected"));
  const mine = rows.filter((r) => r.tool === tool);
  const level = catalog.find((e) => e.source === tool)?.level;
  const at = tool === undefined ? undefined : contact.get(tool);
  const hubAt = new Map(m.hubs.map((h) => [h.key, h]));
  const toolName = (key: string) => (key === SESSION_TOOL ? t("map.toolSessions") : (hubAt.get(key)?.label ?? key).slice(COMPANY_TOOL.length));
  // The +/- toggle above a tool or a container; a closed one shows how many it hides.
  const toggle = (key: string, name: string, n: number, x: number, y: number, dy: number) => {
    const o = open(key);
    const label = t(o ? "map.collapse" : "map.expand", { name, n });
    return (
      <g key={`x:${key}`} transform={`translate(${x} ${y}) rotate(${-rot}) translate(0 ${dy * g}) ${sc}`} className="cursor-pointer" role="button" tabIndex={0}
        aria-expanded={o} aria-label={label} onClick={() => flip(key)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(key); } }}>
        <title>{label}</title>
        <g className="map-press"><circle r="7" className="fill-raised stroke-strong" strokeWidth="1" />
        <path d={o ? "M-3.5 0H3.5" : "M-3.5 0H3.5M0-3.5V3.5"} className="stroke-ink" strokeWidth="1.4" strokeLinecap="round" /></g>
        {!o && <g transform="translate(17 0)"><rect x="-8" y="-6.5" width="16" height="13" rx="6.5" className="fill-sunken stroke-hairline" /><text y="3.5" textAnchor="middle" fontSize="9.5" fontWeight="700" className="fill-ink">{n}</text></g>}
      </g>
    );
  };
  const btn = "grid size-8 place-items-center rounded-md border border-hairline bg-raised text-stone hover:text-ink active:scale-[0.97]";
  return (
    <section aria-labelledby="map-title" className="overflow-hidden rounded-xl border border-hairline bg-raised">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-4 py-3">
        <h2 id="map-title" className="font-semibold">{t("map.title")}</h2>
        <p className="text-xs text-stone">{t("map.help", { n: rows.length })}</p>
      </header>
      <div className="relative bg-[radial-gradient(var(--hairline)_1px,transparent_1px)] [background-size:22px_22px]" onKeyDown={keys}>
        <svg ref={svg} viewBox={view.join(" ")} className="block h-72 w-full sm:h-[30rem] cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} role="group" aria-label={t("map.title")}>
          <defs>
            {(Object.keys(GLOW) as Glow[]).map((g) => (
              <radialGradient key={g} id={`map-glow-${g}`}><stop offset=".74" stopColor={`var(--${GLOW_TINT[g]})`} stopOpacity={GLOW[g]} /><stop offset="1" stopColor={`var(--${GLOW_TINT[g]})`} stopOpacity="0" /></radialGradient>
            ))}
            {(["needs", "stuck"] as const).map((k) => (
              <radialGradient key={k} id={`map-node-glow-${k}`}><stop offset=".5" stopColor={`var(--${TINT[k]})`} stopOpacity=".32" /><stop offset="1" stopColor={`var(--${TINT[k]})`} stopOpacity="0" /></radialGradient>
            ))}
          </defs>
          <g transform={`rotate(${rot})`}>
          {m.hubs.map((h) => {
            const hot = h.needs > 0;
            const al = paths.get(h.key);
            const live = isLive(contact.get(h.key), now);
            const [bx, by] = middle(c, end(h), BEND * side(h.key));
            return (
              <g key={h.key}>
                <path d={curve(c, end(h), BEND * side(h.key))} fill="none" className={`${live ? `stroke-${TINT[h.kind]} map-flow` : al ? `stroke-${TINT[al]}` : "stroke-strong"}`} strokeOpacity={live || al ? 0.9 : 0.55} strokeWidth={al ? 1.8 : 1.4} strokeDasharray={live || al === "needs" ? "5 4" : undefined} />
                {hot && <g transform={`translate(${bx} ${by}) rotate(${-rot})`}><title>{t("map.needsOn", { n: h.needs })}</title><circle r="9" className="fill-raised stroke-torii" /><text y="3.5" textAnchor="middle" fontSize="10.5" fontWeight="700" className="fill-torii">{h.needs}</text></g>}
              </g>
            );
          })}
          {shown.map((n) => { // links inside a tool: thin, in the hub's colour, each node to the one it reports to (or to its hub)
            const h = m.hubs.find((x) => x.key === n.hub);
            if (!h) return null;
            const p = (n.parent === undefined ? undefined : nodeAt.get(n.parent)) ?? h;
            const al = paths.get(n.key);
            return <path key={`t:${n.key}`} d={curve(end(p), end(n), BEND * 0.8 * side(n.key))} fill="none" className={al ? `stroke-${TINT[al]}` : "stroke-strong"} strokeOpacity={al ? 0.85 : 0.5} strokeWidth={al ? 1.6 : 1.1} strokeLinecap="round" />;
          })}
          {directLinks(m, direct, now, seen).map((d) => ( // a short way on screen, yet still a route through ZenArch (rule 14)
            <path key={`d:${d.key}`} d={curve(c, d, BEND / 2)} fill="none" className="stroke-torii map-flow" strokeWidth="2" strokeDasharray="6 4" role="img" aria-label={t("map.direct", { name: d.label })} />
          ))}
          {m.hubs.map((h) => (
            <g key={h.key} transform={`translate(${h.x} ${h.y}) rotate(${-rot})`} className="cursor-pointer" role="button" tabIndex={0} aria-pressed={tool === h.key} onPointerDown={grab(h.key)}
              aria-label={`${toolName(h.key)}: ${t(WORD[h.kind])}`} onClick={tap(() => setTool(tool === h.key ? undefined : h.key))}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTool(tool === h.key ? undefined : h.key); } else if (e.key === "Escape") setTool(undefined); }}>
              <title>{`${toolName(h.key)} · ${t(WORD[h.kind])}${isLive(contact.get(h.key), now) ? ` · ${t("map.live")}` : ""}`}</title>
              <g transform={sc}>
              <rect x="-17" y="-17" width="34" height="34" rx="9" className={`fill-sunken stroke-${TINT[h.kind]}`} strokeWidth="1.6" />
              <circle r="4" className="fill-stone" />
              <g transform="translate(15 -15)"><circle r="6.5" className="fill-raised stroke-hairline" /><Badge kind={h.kind} /></g>
              </g>
              {name(h.key, toolName(h.key), foot(), 12, "fill-ink font-semibold")}
            </g>
          ))}
          {m.hubs.map((h) => toggle(h.key, toolName(h.key), h.count, h.x, h.y, -31))}
          {faint.length > 0 && (
            <g>
              <path d={curve(c, m.add)} fill="none" className="stroke-stone" strokeOpacity=".7" strokeWidth=".9" strokeDasharray="2 4" role="img" aria-label={t("map.addTool")} />
              <g transform={`translate(${m.add.x} ${m.add.y}) rotate(${-rot})`} className="cursor-pointer" role="button" tabIndex={0} aria-pressed={adding}
                aria-label={t("map.addTool")} onClick={pickAdd}
                onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pickAdd(); } else if (ev.key === "Escape") setTool(undefined); }}>
                <title>{t("map.addTool")}</title>
                <rect x="-15" y="-15" width="30" height="30" rx="7" className="fill-raised stroke-stone" strokeWidth="1.2" strokeDasharray="4 3" />
                <path d="M-6 0H6M0-6V6" className="stroke-stone" strokeWidth="1.6" strokeLinecap="round" />
              </g>
            </g>
          )}
          {shown.map((n) => n.holds !== undefined && !n.folder ? ( // a container (an agent company): a small square with three dots, its name under it
            <g key={n.key} transform={`translate(${n.x} ${n.y}) rotate(${-rot})`} className="map-in cursor-grab" onPointerDown={grab(n.key)}>
              <title>{`${n.label} · ${t(WORD[n.kind])}`}</title>
              <g transform={sc}>
              {glows(n)}
              <rect x="-14" y="-14" width="28" height="28" rx="7" className={`fill-sunken stroke-${TINT[n.kind]}`} strokeWidth="1.4" />
              {[-6, 0, 6].map((dx) => <circle key={dx} cx={dx} r="2.2" className="fill-stone" />)}
              <g transform="translate(14 -14)"><circle r="6.5" className="fill-raised stroke-hairline" /><Badge kind={n.kind} /></g>
              </g>
              {name(n.key, clip(n.label, 20), foot(n), 11.5, "fill-ink font-semibold")}
            </g>
          ) : n.folder ? ( // a project folder: a small folder shape in its loudest session's colour, its name under it
            <g key={n.key} transform={`translate(${n.x} ${n.y}) rotate(${-rot})`} className="map-in cursor-grab" onPointerDown={grab(n.key)}>
              <title>{`${t("map.folder", { name: n.path ?? n.label })} · ${t(WORD[n.kind])}`}</title>
              <g transform={sc}>
              {glows(n)}
              <path d="M-14-10h9l3 3.5h16v16.5h-28Z" strokeLinejoin="round" className={`fill-raised stroke-${TINT[n.kind]}`} strokeWidth="1.4" />
              <g transform="translate(14 -10)"><circle r="6.5" className="fill-raised stroke-hairline" /><Badge kind={n.kind} /></g>
              </g>
              {name(n.key, clip(n.label, 18), foot(n), 11.5, "fill-ink font-semibold")}
            </g>
          ) : (
            <g key={n.key} transform={`translate(${n.x} ${n.y}) rotate(${-rot})`} className="map-in cursor-grab" onPointerDown={grab(n.key)}
              {...(n.protection === undefined ? {} : { role: "button", tabIndex: 0, "aria-label": `${n.label}: ${t(WORD[n.kind])}, ${t(`protect.${n.protection.level}`)}`, onClick: tap(() => setProt(n.key)), onKeyDown: (ev: KeyboardEvent) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setProt(n.key); } } })}>
              <title>{`${n.label} · ${n.unknown === true ? t("beat.unknown") : t(WORD[n.kind])}${n.protection === undefined ? "" : ` · ${t(`protect.${n.protection.level}`)}`}`}</title>
              <g transform={sc}>
              {glows(n)}
              {n.kind === "needs" && <circle r="16" fill="none" className="map-pulse stroke-torii" strokeWidth="1.5" />}
              <circle r="17" className={`fill-raised stroke-${TINT[n.kind]}`} strokeOpacity={n.unknown === true ? ".8" : ".5"} {...(n.unknown === true ? { strokeDasharray: "4 3", strokeWidth: 1.6 } : {})} />
              <g transform="translate(-11 -12)" className={n.kind === "working" ? "map-breathe" : undefined}><Mark size={22} tint={TINT[n.kind]} /></g>
              <g transform="translate(13 -12)"><circle r="6.5" className="fill-raised stroke-hairline" /><Badge kind={n.kind} /></g>
              {n.protection !== undefined && <g transform="translate(13 12)"><circle r="6.5" className="fill-raised stroke-hairline" /><ProtGlyph level={n.protection.level} /></g>}
              </g>
              {name(n.key, n.label, foot(n), 11.5, "fill-stone")}
            </g>
          ))}
          {shown.map((n) => (n.holds === undefined ? null : toggle(n.key, n.label, n.holds, n.x, n.y, -26)))}
          <g transform={`translate(${c.x} ${c.y}) rotate(${-rot}) scale(${Math.min(g, 1.6)})`} className="cursor-pointer" role="button" tabIndex={0} aria-label={`${t("map.assistant")}: ${t("map.open")} · ${glowWord}`}
            onPointerDown={grab(CENTRE)} onClick={tap(onAssistant)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAssistant(); } }}>
            <title>{`${t("map.assistant")} · ${glowWord}`}</title>
            {(Object.keys(GLOW) as Glow[]).map((g) => ( // one layer per state, crossfaded by opacity only (composite-only, no layout)
              <g key={g} className={g === glow && g === "needs" ? "map-glow-pulse" : undefined}><circle r={GLOW_R} fill={`url(#map-glow-${g})`} className="map-glow" data-on={g === glow} /></g>
            ))}
            <g className="map-hold">
            <circle r="44" className="fill-raised stroke-torii" strokeOpacity=".6" strokeWidth="1.5" />
            <circle r="52" fill="none" className="stroke-hairline" strokeDasharray="2 5" />
            <g transform="translate(-26 -28)"><Mark size={52} /></g>
            <text y="70" textAnchor="middle" fontSize="12.5" fontWeight="600" className="fill-ink">{t("map.assistant")}</text>
            <text y="86" textAnchor="middle" fontSize="11" className="fill-stone">{t("map.open")}</text>
            </g>
          </g>
          </g>
        </svg>
        <div className="absolute end-3 top-3 flex flex-col gap-1">
          <ToolsPlus t={t} />
          <button type="button" className={btn} onClick={() => zoom(0.8)} aria-label={t("map.zoomIn")} title={t("map.zoomIn")}><Plus size={14} aria-hidden /></button>
          <button type="button" className={btn} onClick={() => zoom(1.25)} aria-label={t("map.zoomOut")} title={t("map.zoomOut")}><Minus size={14} aria-hidden /></button>
          <button type="button" className={btn} onClick={() => setVb(undefined)} aria-label={t("map.fit")} title={t("map.fit")}><Maximize2 size={14} aria-hidden /></button>
          <button type="button" className={btn} onClick={north} aria-label={t("map.north", { n: Math.round(rot) })} title={t("map.north", { n: Math.round(rot) })}>
            <svg viewBox="-8 -8 16 16" width="16" height="16" aria-hidden style={{ transform: `rotate(${rot}deg)` }}>
              <path d="M0-7 2.8 0H-2.8Z" className="fill-torii" /><path d="M0 7 2.8 0H-2.8Z" className="fill-stone" />
            </svg>
          </button>
        </div>
        {panel && (
          <dl className="absolute bottom-3 start-3 grid min-w-52 grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border border-hairline bg-raised p-3 text-xs shadow-sm" aria-label={toolName(panel.key)}>
            <dt className="col-span-2 flex items-center justify-between gap-3 text-sm font-semibold text-ink">{toolName(panel.key)}
              <button type="button" className="text-stone hover:text-ink" onClick={() => setTool(undefined)} aria-label={t("map.panelClose")}><X size={14} aria-hidden /></button></dt>
            <dt className="text-stone">{t("map.panelStatus")}</dt><dd className="flex items-center gap-1.5"><svg viewBox="-7 -7 14 14" width="12" height="12" aria-hidden><Badge kind={panel.kind} /></svg>{t(WORD[panel.kind])}</dd>
            <dt className="text-stone">{t("map.panelContact")}</dt><dd>{at === undefined ? t("map.panelNone") : t("map.panelAgo", { d: duration(Math.max(0, now - at), lang) })}</dd>
            {level !== undefined && <><dt className="text-stone">{t("alevel.title")}</dt><dd>{t(`alevel.${level}`)}</dd></>}
            <dt className="text-stone">{t("map.panelSessions")}</dt><dd>{mine.length}</dd>
            <dt className="text-stone">{t("map.panelNeeds")}</dt><dd className={mine.some((r) => r.kind === "needs") ? "font-semibold text-torii" : ""}>{mine.filter((r) => r.kind === "needs").length}</dd>
          </dl>
        )}
        {adding && (
          <section className="absolute bottom-3 start-3 max-h-[85%] w-72 overflow-y-auto rounded-lg border border-dashed border-hairline bg-raised p-3 text-xs shadow-sm" aria-label={t("map.addTool")}>
            <h3 className="flex items-center justify-between gap-3 text-sm font-semibold text-ink">{t("map.addTool")}
              <button type="button" className="text-stone hover:text-ink" onClick={() => setTool(undefined)} aria-label={t("map.panelClose")}><X size={14} aria-hidden /></button></h3>
            <p className="mt-1 text-stone">{t("map.addNote")}</p>
            <ul>
              {faint.map((e) => (
                <li key={e.id} className="mt-2 border-t border-hairline pt-2">
                  <p className="font-semibold text-ink">{e.name}</p>
                  <p><span className="text-stone">{t("map.ghostRole")}: </span>{e.role}</p>
                  <p><span className="text-stone">{t("map.panelStatus")}: </span>{ghostState(e)}</p>
                  {/^https:\/\//.test(e.url) && <a className="underline hover:text-torii" href={e.url} target="_blank" rel="noopener noreferrer">{t("map.ghostLink")}</a>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {nodeAt.get(prot ?? "")?.protection !== undefined && (
          <Dialog title={t("protect.title", { name: nodeAt.get(prot ?? "")?.label ?? "" })} closeLabel={t("protect.close")} onClose={() => setProt(undefined)}><ProtectionDetail p={nodeAt.get(prot ?? "")!.protection!} t={t} /></Dialog>
        )}
        {m.more > 0 && <p className="absolute start-3 top-3 rounded-full border border-hairline bg-raised px-2 py-0.5 text-xs text-stone">{t("map.more", { n: m.more })}</p>}
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline px-4 py-2 text-xs text-stone">
        {(["needs", "working", "stuck", "idle"] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5"><svg viewBox="-7 -7 14 14" width="12" height="12" aria-hidden><Badge kind={k} /></svg>{t(WORD[k])}</span>
        ))}
        {faint.length > 0 && <span className="flex items-center gap-1.5"><svg viewBox="-9 -9 18 18" width="14" height="14" aria-hidden><rect x="-7" y="-7" width="14" height="14" rx="3" fill="none" className="stroke-stone" strokeWidth="1.2" strokeDasharray="3 2" /><path d="M-3.5 0H3.5M0-3.5V3.5" className="stroke-stone" strokeWidth="1.2" /></svg>{t("map.addLegend")}</span>}
        {rows.some((r) => r.unknown === true) && <span className="flex items-center gap-1.5"><svg viewBox="-9 -9 18 18" width="14" height="14" aria-hidden><circle r="6.5" fill="none" className="stroke-stone" strokeWidth="1.4" strokeDasharray="3.5 2.5" /></svg>{t("map.unknown")}</span>}
        <span className="flex items-center gap-1.5"><svg viewBox="0 0 22 6" width="22" height="6" aria-hidden><line x1="1" y1="3" x2="21" y2="3" className="stroke-stone" strokeWidth="1.4" strokeDasharray="5 4" /></svg>{t("map.live")}</span>
        <span className="flex items-center gap-1.5"><svg viewBox="-7 -7 14 14" width="14" height="14" aria-hidden><circle r="6.5" fill={`url(#map-glow-${glow})`} /><circle r="2.5" fill={`var(--${GLOW_TINT[glow]})`} /></svg>{t("map.glowLegend", { state: t(GLOW_WORD[glow]) })}</span>
        <span>{t("map.legendNote")}</span>
      </footer>
    </section>
  );
}
