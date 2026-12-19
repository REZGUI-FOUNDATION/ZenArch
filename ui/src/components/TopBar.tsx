// The top bar of the app shell (#88): the page title and what waits, the level switch, the link
// state and the theme switch. Below the lg breakpoint it also carries the tabs (no sidebar there).
import { Bell, Moon, Search, Sun } from "lucide-react";
import type { Key, T } from "../lib/i18n.ts";
import type { WatchView } from "../lib/gateway-view.ts";
import type { Assistant, Level, TabId } from "../lib/prefs.ts";
import type { Link } from "../lib/link.ts";
import type { Health } from "../lib/health.ts";
import { HealthSign } from "./HealthSign.tsx";
import { LinkWord } from "./LinkState.tsx";
import { Mark } from "./Mark.tsx";
import { TAB_ICON } from "./Sidebar.tsx";
import { ModeSwitch } from "./ModeSwitch.tsx";
import { ModelPill } from "./ModelPill.tsx";
import { StopButton } from "./StopButton.tsx";

const LEVELS: Level[] = ["seat", "ops", "hq"];

interface Props {
  tabs: TabId[]; tab: TabId; level: Level; onLevel: (l: Level) => void;
  link: Link; health: Health | undefined; needs: number; onJump: () => void; dark: boolean; onTheme: () => void; t: T;
  /** The chosen assistant; unset on the phone's own page, which has no pill. */
  assistant?: Assistant | undefined; pill: boolean; watch?: WatchView | undefined;
}

export function TopBar({ tabs, tab, level, onLevel, link, health, needs, onJump, dark, onTheme, t, assistant, pill, watch }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hairline px-4 py-3 sm:px-6">
      <a href="#command" className="lg:hidden" aria-label="ZenArch"><Mark size={24} /></a>
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{t(`tab.${tab}` as Key)}</h1>
        <div className="flex flex-wrap items-center gap-x-3 text-sm">
          <p className="text-stone" aria-live="polite">{needs > 0 ? t("top.waitSome", { n: needs }) : t(`level.${level}`)}</p>
          <HealthSign health={health} t={t} />
        </div>
      </div>
      <button type="button" onClick={onJump} aria-label={t("jump.open")} aria-keyshortcuts="Control+K"
        className="ms-auto flex items-center gap-2 rounded-full border border-hairline bg-raised px-3 py-1.5 text-sm text-stone transition-colors hover:text-ink active:scale-[0.97]">
        <Search size={14} aria-hidden /><span className="hidden xl:inline">{t("jump.title")}</span>
        <kbd className="hidden rounded border border-hairline px-1 font-mono text-[11px] xl:inline">Ctrl K</kbd>
      </button>
      <div role="radiogroup" aria-label={t("level.label")} className="order-last flex w-full overflow-x-auto rounded-full sm:order-none sm:w-auto border border-hairline bg-sunken p-0.5 text-sm">
        {LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={l === level} onClick={() => onLevel(l)}
            className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 transition-colors sm:flex-none active:scale-[0.97] ${l === level ? "bg-raised font-semibold text-ink shadow-[0_0_0_1px_var(--hairline)]" : "text-stone hover:text-ink"}`}>
            {t(`level.${l}`)}
          </button>
        ))}
      </div>
      <p className="flex items-center gap-2 rounded-full border border-hairline bg-raised px-3 py-1.5 text-sm"><LinkWord link={link} t={t} /></p>
      {pill && <ModelPill t={t} assistant={assistant} watch={watch} />}
      <ModeSwitch t={t} />
      {/* Stop, the bell and the theme move as one group: a narrow bar never leaves one round button alone on a line. */}
      <div className="flex shrink-0 items-center gap-2">
      <StopButton t={t} />
      <a href={tabs.includes("needs") ? "#needs" : "#command"} aria-label={needs > 0 ? t("needs.count", { n: needs }) : t("bell.none")} title={needs > 0 ? t("needs.count", { n: needs }) : t("bell.none")}
        className="relative grid size-9 place-items-center rounded-full border border-hairline bg-raised text-stone transition-colors hover:text-ink">
        <Bell size={16} strokeWidth={1.75} aria-hidden />
        {needs > 0 && <span className="absolute -end-1 -top-1 grid min-w-4 place-items-center rounded-full bg-torii px-1 text-[10px] font-semibold text-on-accent tabular-nums">{needs}</span>}
      </a>
      <button type="button" onClick={onTheme} aria-label={t("theme.switch")} title={t("theme.switch")}
        className="grid size-9 place-items-center rounded-full border border-hairline bg-raised text-stone transition-colors hover:text-ink active:scale-[0.97]">
        {dark ? <Sun size={16} strokeWidth={1.75} aria-hidden /> : <Moon size={16} strokeWidth={1.75} aria-hidden />}
      </button>
      </div>
      <nav aria-label={t("nav.label")} className="order-last -mx-1 flex w-full gap-1 overflow-x-auto lg:hidden">
        {tabs.map((id) => {
          const Icon = TAB_ICON[id];
          return (
            <a key={id} href={`#${id}`} aria-current={id === tab ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm ${id === tab ? "bg-raised font-semibold text-ink" : "text-stone"}`}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />{t(`tab.${id}` as Key)}
              {id === "needs" && needs > 0 && <span className="text-xs font-semibold tabular-nums text-torii" aria-label={t("needs.count", { n: needs })}>{needs}</span>}
            </a>
          );
        })}
      </nav>
    </header>
  );
}
