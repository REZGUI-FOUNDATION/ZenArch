// The line under the message box (P1-033), laid out like the reference chat: where you work on the left
// (project, this computer, git branch), who answers and the permission mode on the right.
import { GitBranch, Laptop } from "lucide-react";
import type { ReactNode } from "react";
import type { T } from "../lib/i18n.ts";

const ITEM = "inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-stone";

export function ComposerFooter({ t, project, picker, usage, mode, branch }: { t: T; /** The git branch of the chat's folder (P1-036); hidden when null. */ branch: string | null; /** The permission mode menu (ModeMenu). */ mode: ReactNode; /** The project menu (ChatTools). */ project: ReactNode; /** Who answers (ModelPicker). */ picker: ReactNode; /** The usage line, in the middle (P1-045). */ usage?: ReactNode }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 px-1">
      {project}
      <span className={ITEM} title={t("footer.localHint")}><Laptop size={14} aria-hidden />{t("footer.local")}</span>
      {branch !== null && <span className={ITEM} title={t("footer.branchHint")}><GitBranch size={14} aria-hidden /><span className="sr-only">{t("footer.branch")}: </span><bdi className="max-w-40 truncate">{branch}</bdi></span>}
      <span className="flex min-w-0 flex-1 justify-center max-xl:order-last max-xl:basis-full">{usage}</span>
      {picker}
      {mode}
    </div>
  );
}
