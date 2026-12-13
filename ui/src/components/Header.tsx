// The top bar: the mark, the tabs of the current level, the level switch and the link state.
import { Compass, Gauge, Network, Settings2, ShieldCheck, SquareTerminal } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Key, T } from "../lib/i18n.ts";
import type { Level, TabId } from "../lib/prefs.ts";
import type { LinkStatus } from "../lib/stream.ts";
import { Mark } from "./Mark.tsx";
import { Shape } from "./Status.tsx";

const ICON: Record<TabId, LucideIcon> = { command: Compass, sessions: SquareTerminal, agents: Network, quota: Gauge, security: ShieldCheck, settings: Settings2 };
const LEVELS: Level[] = ["seat", "ops", "hq"];

interface Props { tabs: TabId[]; tab: TabId; level: Level; onLevel: (l: Level) => void; link: LinkStatus; linkWord: string; t: T }

export function Header({ tabs, tab, level, onLevel, link, linkWord, t }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-hairline py-2">
      <a href="#command" className="flex items-center gap-2 rounded-md py-1 font-semibold"><Mark size={22} />ZenArch</a>
      <nav aria-label={t("nav.label")} className="order-last -mx-2 flex w-full gap-1 overflow-x-auto lg:order-none lg:mx-0 lg:w-auto">
        {tabs.map((id) => {
          const Icon = ICON[id];
          const on = id === tab;
          return (
            <a key={id} href={`#${id}`} aria-current={on ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-2 py-2 text-sm transition-colors ${on ? "border-ink text-ink" : "border-transparent text-stone hover:text-ink"}`}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              {t(`tab.${id}` as Key)}
            </a>
          );
        })}
      </nav>
      <div role="radiogroup" aria-label={t("level.label")} className="ms-auto flex rounded-md border border-strong p-0.5 text-sm">
        {LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={l === level} onClick={() => onLevel(l)}
            className={`rounded-sm px-2.5 py-1 transition-colors ${l === level ? "bg-ink text-paper" : "text-stone hover:text-ink"}`}>
            {t(`level.${l}`)}
          </button>
        ))}
      </div>
      <p role="status" aria-live="polite" className="flex items-center gap-1.5 text-sm text-stone">
        {link !== "denied" && <Shape kind={link === "live" ? "working" : link === "lost" ? "stuck" : "idle"} />}
        {linkWord}
      </p>
    </header>
  );
}
