// The + button (P6-145): on the network map and in Connections. A small menu opens from it: Search this computer, Add by hand,
// Install a tool (the install wizard). Each opens in a dialog. Nothing is searched until the person chooses; the menu
// opens from its button, 140 ms, and Escape closes it. The words are in i18n-tools.ts.
import { Plus, Search, SquarePen, Download } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import type { T } from "../lib/i18n.ts";
import { Dialog } from "./Dialog.tsx";
import { InstallWizard } from "./InstallWizard.tsx";
import { ToolAdd } from "./ToolAdd.tsx";
import { ToolSearch } from "./ToolSearch.tsx";

type Panel = "search" | "add" | "install";
const ITEM = "flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-ink/5 focus-visible:outline-2";

export function ToolsPlus({ t, className = "" }: { t: T; className?: string }) {
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const open = (p: Panel): void => { setMenu(false); setPanel(p); };
  const item = (p: Panel, icon: ReactNode, key: "tools.search" | "tools.add" | "tools.install") => (
    <button type="button" role="menuitem" className={ITEM} onClick={() => open(p)}>{icon}<span>{t(key)}</span></button>
  );
  return (
    <div className={`relative ${className}`} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMenu(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && menu) { e.stopPropagation(); setMenu(false); } }}>
      <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={t("tools.plus")} title={t("tools.plus")} onClick={() => setMenu((m) => !m)}
        className="grid size-8 place-items-center rounded-md border border-hairline bg-raised text-stone transition-transform duration-150 ease-out hover:text-ink active:scale-[0.97] focus-visible:outline-2">
        <Plus size={16} aria-hidden />
      </button>
      {menu && (
        <div role="menu" aria-label={t("tools.menu")} className="pop absolute end-0 top-full z-40 mt-2 w-56 rounded-lg border border-hairline bg-overlay p-1 shadow-xl">
          {item("search", <Search size={14} aria-hidden className="shrink-0" />, "tools.search")}
          {item("add", <SquarePen size={14} aria-hidden className="shrink-0" />, "tools.add")}
          {item("install", <Download size={14} aria-hidden className="shrink-0" />, "tools.install")}
        </div>
      )}
      {panel === "search" && <Dialog title={t("tools.search")} closeLabel={t("tools.close")} onClose={() => setPanel(undefined)}><ToolSearch t={t} onAdd={() => setPanel("add")} /></Dialog>}
      {panel === "add" && <Dialog title={t("tools.addTitle")} closeLabel={t("tools.close")} onClose={() => setPanel(undefined)}><ToolAdd t={t} /></Dialog>}
      {panel === "install" && (
        <Dialog title={t("tools.installTitle")} closeLabel={t("tools.close")} onClose={() => setPanel(undefined)}>
          <p className="text-xs text-stone">{t("tools.installHelp")}</p>
          <InstallWizard t={t} />
        </Dialog>
      )}
    </div>
  );
}
