// The jump box (#88, mockup v3): Ctrl+K (or Cmd+K) opens it; type, move with the arrows, Enter goes.
import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Key, T } from "../lib/i18n.ts";
import { filter, targets } from "../lib/jump.ts";
import type { TabId } from "../lib/prefs.ts";
import type { Row } from "../lib/rows.ts";
import { Shape } from "./Status.tsx";

interface Props { tabs: TabId[]; rows: Row[]; t: T; onClose: () => void }

export function JumpBox({ tabs, rows, t, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const hits = filter(targets(tabs.map((id) => ({ id, label: t(`tab.${id}` as Key) })), rows), query);
  const go = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    location.hash = hit.href;
    onClose();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") setAt((i) => Math.min(hits.length - 1, i + 1));
    else if (e.key === "ArrowUp") setAt((i) => Math.max(0, i - 1));
    else if (e.key === "Enter") go(at);
    else return;
    e.preventDefault();
  };
  return (
    <div className="fixed inset-0 z-50 grid items-start justify-items-center bg-sunken/60 px-4 pt-[12vh]" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-label={t("jump.title")} onClick={(e) => e.stopPropagation()} onKeyDown={keys}
        className="drawer w-full max-w-lg overflow-hidden rounded-xl border border-hairline bg-overlay shadow-2xl">
        <label className="flex items-center gap-2 border-b border-hairline px-4 py-3">
          <Search size={16} className="text-stone" aria-hidden />
          <input ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} placeholder={t("jump.placeholder")}
            role="combobox" aria-expanded="true" aria-controls="jump-list" aria-activedescendant={hits[at] ? `jump-${at}` : undefined}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-stone" />
          <kbd className="rounded border border-hairline px-1.5 font-mono text-[11px] text-stone">Esc</kbd>
        </label>
        <ul id="jump-list" role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {hits.length === 0 && <li className="px-3 py-2 text-sm text-stone">{t("jump.none")}</li>}
          {hits.map((x, i) => (
            <li key={x.key} id={`jump-${i}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => go(i)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm ${i === at ? "bg-raised" : ""}`}>
              {x.kind ? <Shape kind={x.kind} /> : <span className="size-3" aria-hidden />}
              <bdi className="font-semibold">{x.label}</bdi>
              {x.detail !== undefined && <bdi className="truncate font-mono text-xs text-stone">{x.detail}</bdi>}
              <span className="ms-auto text-xs text-stone">{x.key.startsWith("t:") ? t("jump.page") : t(x.href === "#sessions" ? "tab.sessions" : "tab.agents")}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
