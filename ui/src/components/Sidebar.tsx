// The sidebar of the app shell (#88): the mark, the tabs in groups with their counts, and the road
// ahead (greyed items with the roadmap phase that brings them, nothing hidden: ROADMAP rule 12).
import { Activity, Bot, Brain, Compass, Inbox, Gauge, KanbanSquare, MessageSquareReply, Network, Settings2, ShieldCheck, SquareTerminal } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Key, T } from "../lib/i18n.ts";
import type { TabId } from "../lib/prefs.ts";
import { Mark } from "./Mark.tsx";
import { ReportProblem } from "./ReportProblem.tsx";

export const TAB_ICON: Record<TabId, LucideIcon> = { command: Compass, needs: Inbox, sessions: SquareTerminal, agents: Network, tasks: KanbanSquare, quota: Gauge, health: Activity, security: ShieldCheck, settings: Settings2 };
const GROUPS: { title?: Key; tabs: TabId[] }[] = [
  { tabs: ["command", "needs"] },
  { title: "nav.watch", tabs: ["sessions", "agents", "tasks", "quota"] },
  { title: "nav.trust", tabs: ["health", "security", "settings"] },
];
// Phases from ROADMAP.md (version 1 and after 1.0 tables).
const ROAD: { key: Key; icon: LucideIcon; phase: number }[] = [
  { key: "road.decisions", icon: MessageSquareReply, phase: 2 },
  { key: "road.models", icon: Bot, phase: 7 },
  { key: "road.brain", icon: Brain, phase: 8 },
];

interface Props { tabs: TabId[]; tab: TabId; counts: Partial<Record<TabId, number>>; needs: number; t: T }

export function Sidebar({ tabs, tab, counts, needs, t }: Props) {
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col gap-1 overflow-y-auto border-e border-hairline bg-sunken px-3 py-4 lg:flex">
      <a href="#command" className="mb-3 flex items-center gap-2.5 rounded-md px-2 py-1 text-base font-semibold"><Mark size={24} />ZenArch</a>
      <nav aria-label={t("nav.label")} className="flex flex-col gap-0.5 text-sm">
        {GROUPS.map((g, i) => {
          const shown = g.tabs.filter((id) => tabs.includes(id));
          if (shown.length === 0) return null;
          return (
            <div key={i} className="flex flex-col gap-0.5">
              {g.title && <p className="px-2 pt-4 pb-1.5 text-xs text-stone">{t(g.title)}</p>}
              {shown.map((id) => {
                const Icon = TAB_ICON[id];
                const on = id === tab;
                const n = id === "command" || id === "needs" ? needs : counts[id];
                return (
                  <a key={id} href={`#${id}`} aria-current={on ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 transition-colors ${on ? "bg-raised font-semibold text-ink shadow-[inset_2px_0_0_var(--ink)] rtl:shadow-[inset_-2px_0_0_var(--ink)]" : "text-stone hover:bg-raised hover:text-ink"}`}>
                    <Icon size={16} strokeWidth={1.75} aria-hidden />
                    {t(`tab.${id}` as Key)}
                    {n !== undefined && n > 0 && (
                      <span className={`ms-auto text-xs tabular-nums ${id === "command" || id === "needs" ? "font-semibold text-torii" : "text-stone"}`}
                        aria-label={id === "command" || id === "needs" ? t("needs.count", { n }) : undefined}>{n}</span>
                    )}
                  </a>
                );
              })}
            </div>
          );
        })}
        <p className="px-2 pt-4 pb-1.5 text-xs text-stone">{t("nav.road")}</p>
        <ul className="flex flex-col gap-0.5">
          {ROAD.map(({ key, icon: Icon, phase }) => (
            <li key={key} className="flex items-center gap-2.5 px-2.5 py-2 text-stone opacity-70">
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              {t(key)}
              <span className="ms-auto whitespace-nowrap rounded-full border border-hairline px-1.5 text-[11px]">{t("road.phase", { n: phase })}</span>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-auto flex flex-col gap-1 border-t border-hairline px-2 pt-3 text-xs text-stone">
        <ReportProblem t={t} className="underline underline-offset-2 hover:text-ink" />
        <p className="font-mono" dir="ltr">{location.host}</p>
      </div>
    </aside>
  );
}
