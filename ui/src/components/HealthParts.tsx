// The small pieces every section of the Health page shares (P6-109): the section, the confirm, the failure line.
import type { ReactNode } from "react";
import type { Act } from "../hooks/useHealthAct.ts";
import type { T } from "../lib/i18n.ts";
import { Dialog } from "./Dialog.tsx";

const press = "transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100";
export const main = `min-h-10 rounded-md border border-ink bg-ink px-4 py-1.5 text-sm font-semibold text-paper ${press}`;
export const quiet = `min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink ${press}`;

export function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`health-${id}`} className="mt-9">
      <h2 id={`health-${id}`} tabIndex={-1} className="text-lg font-semibold">{title}</h2>
      {hint !== undefined && <p className="mt-1 max-w-prose text-sm text-stone">{hint}</p>}
      {children}
    </section>
  );
}

/** Short facts in one line, each kept in its own direction. */
export function Facts({ of }: { of: string[] }) {
  return <>{of.map((f, i) => <span key={f}>{i > 0 && " · "}<bdi>{f}</bdi></span>)}</>;
}

export function Failed({ act, at, t }: { act: Act; at: string; t: T }) {
  if (act.failed?.at !== at) return null;
  return <p role="alert" className="mt-2 text-sm text-torii">{t("health.failed", { why: act.failed.why === "" ? t("health.offline") : act.failed.why })}</p>;
}

/** A confirm for what lets more happen later. It says plainly what it allows; taking a permission back needs none. */
export function Sure({ title, lines, yes, busy, onYes, onNo, t }: { title: string; lines: string[]; yes: string; busy: boolean; onYes: () => void; onNo: () => void; t: T }) {
  return (
    <Dialog title={title} closeLabel={t("health.cancel")} onClose={onNo}>
      <div className="space-y-2 text-sm">{lines.map((l) => <p key={l}>{l}</p>)}</div>
      <button type="button" disabled={busy} onClick={onYes} className={`${main} mt-4`}>{yes}</button>
    </Dialog>
  );
}
