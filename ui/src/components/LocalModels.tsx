// The models of one gateway in the model menu (P6-136): first "Automatic", the default, with what it means; then the routes the
// gateway really lists in plain names; then "A certain model" with a search over the full list. The list never runs longer than
// the screen: it scrolls inside its own box, and the search shows at most 40 names.
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { T } from "../lib/i18n.ts";
import type { Key } from "../lib/i18n.ts";
import { findModels, menuOf } from "../lib/model-menu.ts";
import type { Route } from "../lib/model-menu.ts";

const ITEM = "flex min-h-9 w-full items-start gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-ink/5 focus-visible:outline-2";
const Tick = ({ on }: { on: boolean }) => <Check size={14} aria-hidden className={`mt-1 ${on ? "shrink-0" : "invisible shrink-0"}`} />;

interface Props { t: T; models: readonly string[]; routes: readonly Route[]; model: string; onPick: (model: string) => void }

export function LocalModels({ t, models, routes, model, onPick }: Props) {
  const menu = menuOf(models, routes);
  const [certain, setCertain] = useState(false);
  const [q, setQ] = useState("");
  const head = useRef<HTMLButtonElement>(null);
  // The search opens under the menu's own scroll: bring its title to the top so the list below it is in view.
  useEffect(() => { if (certain) head.current?.scrollIntoView({ block: "start" }); }, [certain]);
  const found = findModels(menu.models, q);
  const auto = model === "" || model === "auto";
  const word = (name: Key | string): string => (name.startsWith("ch.menu.") ? t(name as Key) : name);
  return (
    <>
      <button type="button" role="menuitemradio" aria-checked={auto} onClick={() => onPick("")} className={ITEM}>
        <Tick on={auto} /><span className="flex-1"><b className="block font-semibold">{t("ch.menu.auto")}</b><small className="text-stone">{t("ch.menu.auto.note")}</small></span>
      </button>
      {menu.routes.map((r) => (
        <button key={r.id} type="button" role="menuitemradio" aria-checked={model === r.id} onClick={() => onPick(r.id)} className={ITEM}>
          <Tick on={model === r.id} /><span className="flex-1"><b className="block font-semibold">{word(r.name)}</b>{r.note !== undefined && <small className="text-stone">{t(r.note as Key)}</small>}</span>
        </button>
      ))}
      <button ref={head} type="button" role="menuitem" aria-expanded={certain} onClick={() => setCertain(!certain)} className={ITEM}>
        <Tick on={!auto && !menu.routes.some((r) => r.id === model)} />
        <span className="flex-1"><b className="block font-semibold">{t("ch.menu.certain")}</b><small className="text-stone">{t("ch.menu.certain.note")}</small></span>
        <ChevronDown size={14} aria-hidden className={`mt-1 text-stone transition-transform duration-150 ${certain ? "rotate-180" : ""}`} />
      </button>
      {certain && (
        <div className="px-1 pb-1">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={t("ch.menu.search")} aria-label={t("ch.menu.search")} dir="ltr"
            className="mb-1 min-h-9 w-full rounded-md border border-strong bg-paper px-2 text-sm" />
          <div>
            {found.shown.map((m) => (
              <button key={m} type="button" role="menuitemradio" aria-checked={m === model} onClick={() => onPick(m)} className={`${ITEM} items-center`}>
                <Tick on={m === model} /><bdi className="flex-1 truncate">{m}</bdi>
              </button>
            ))}
            {found.shown.length === 0 && <p className="px-2 py-1 text-xs text-stone">{t("ch.menu.none")}</p>}
            {found.more > 0 && <p className="px-2 py-1 text-xs text-stone">{t("ch.menu.more", { n: found.more })}</p>}
          </div>
        </div>
      )}
    </>
  );
}
