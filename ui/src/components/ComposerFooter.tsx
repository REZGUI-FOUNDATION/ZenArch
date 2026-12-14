// The line under the message box (P1-033), laid out like the reference chat: where you work on the left
// (project, this computer, branch), who answers and the permission mode on the right.
import { Box, ChevronDown, GitBranch, Laptop, ShieldCheck } from "lucide-react";
import { projectName } from "../lib/composer.ts";
import type { T } from "../lib/i18n.ts";
import { Soon } from "./Soon.tsx";

const ITEM = "inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-stone";

export function ComposerFooter({ t, cwd, model }: { t: T; cwd: string | null; model: string }) {
  const project = projectName(cwd);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 px-1">
      {project !== null && <span className={ITEM} title={cwd ?? ""}><Box size={14} aria-hidden /><bdi className="truncate">{project}</bdi></span>}
      <span className={ITEM} title={t("footer.localHint")}><Laptop size={14} aria-hidden />{t("footer.local")}</span>
      <Soon t={t} icon={<GitBranch size={14} aria-hidden />} label={t("footer.branch")} phase={1} />
      <span className="flex-1" />
      <span className={`${ITEM} text-ink`} title={t("footer.model")}><bdi className="truncate">{model}</bdi><ChevronDown size={12} aria-hidden className="text-stone/60" /></span>
      <Soon t={t} icon={<><ShieldCheck size={14} aria-hidden /><span className="text-xs">{t("footer.normal")}</span></>} label={t("footer.mode")} phase={2} />
    </div>
  );
}
