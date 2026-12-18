// The line under the message box (P1-033, P6-136). A new person sees one thing: who answers (the model choice). The project, the
// permission mode, the git branch and the usage fold behind one "More" control, and once it is opened it stays open (kept in this
// browser). What is not built yet is not shown.
import { ChevronDown, GitBranch, Laptop, ShieldAlert } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { readMore, saveMore } from "../lib/footer-more.ts";
import type { T } from "../lib/i18n.ts";

const ITEM = "inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-stone";

export function ComposerFooter({ t, project, picker, usage, mode, branch, god = false }: { t: T; /** The chat is in Bypass permissions: a red "Godmode" mark stays in sight, even with "More" closed. */ god?: boolean; /** The git branch of the chat's folder (P1-036); hidden when null. */ branch: string | null; /** The permission mode menu (ModeMenu). */ mode: ReactNode; /** The project menu (ChatTools). */ project: ReactNode; /** Who answers (ModelPicker). */ picker: ReactNode; /** The usage line, in the middle (P1-045). */ usage?: ReactNode }) {
  const [more, setMore] = useState(readMore);
  const toggle = (): void => { saveMore(!more); setMore(!more); };
  return (
    <div className="mt-1 px-1">
      <div className="flex items-center justify-between gap-2">
        {picker}
        {god && <span role="status" title={t("gm.mark")} className="ms-auto inline-flex min-h-7 items-center gap-1 rounded-full border border-torii/40 bg-torii/10 px-2 text-xs font-semibold text-torii"><ShieldAlert size={13} strokeWidth={2} aria-hidden />{t("gm.label")}<span className="sr-only">: {t("gm.mark")}</span></span>}
        <button type="button" onClick={toggle} aria-expanded={more} aria-controls="composer-more" aria-label={t("ch.more.label")}
          className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs text-stone transition-transform duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 active:scale-[0.97] motion-reduce:transition-none">
          {t("ch.more")}<ChevronDown size={12} aria-hidden className={`transition-transform duration-150 ${more ? "rotate-180" : ""}`} />
        </button>
      </div>
      {more && (
        <div id="composer-more" className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          {project}
          <span className={ITEM} title={t("footer.localHint")}><Laptop size={14} aria-hidden />{t("footer.local")}</span>
          {branch !== null && <span className={ITEM} title={t("footer.branchHint")}><GitBranch size={14} aria-hidden /><span className="sr-only">{t("footer.branch")}: </span><bdi className="max-w-40 truncate">{branch}</bdi></span>}
          {mode}
          <span className="flex min-w-0 basis-full justify-center">{usage}</span>
        </div>
      )}
    </div>
  );
}
