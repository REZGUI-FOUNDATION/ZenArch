// The ZenArch check in the chat (P6-134): a card that ZenArch drew from its own message (`from: "zenarch"`), visibly its own
// with the mark and the words "ZenArch check". The rows are plain words in the language of the screen. The sensors row of a
// Claude Code that is off says "optional" and is never drawn as a fault.
import { allWell, shownRows } from "../lib/check-card.ts";
import type { CheckRow } from "../lib/connect-steps.ts";
import type { T } from "../lib/i18n.ts";
import { MarkDrawing } from "./WaitingMark.tsx";

const DOT = { ok: "bg-moss", weak: "bg-ochre", broken: "bg-torii", off: "bg-transparent ring-[1.5px] ring-strong ring-inset" } as const;

export function CheckCard({ t, rows, fresh }: { t: T; rows: readonly CheckRow[]; fresh: boolean }) {
  const well = allWell(rows, t);
  return (
    <section aria-label={t("cs.check.label")} className={`w-full rounded-[10px] border border-hairline bg-raised px-3 py-2.5 ${fresh ? "arrive" : ""}`} style={fresh ? { transitionDelay: "250ms" } : undefined}>
      <p className="flex items-center gap-2 font-semibold"><MarkDrawing size={18} still /><span>{t("cs.check.label")}: {t(well ? "cs.check.ok" : "cs.check.look")}</span></p>
      <ul className="mt-1.5 list-none p-0">
        {shownRows(rows, t).map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-0.5 text-[15px]">
            <span aria-hidden className={`size-[9px] flex-none rounded-full ${DOT[r.dot]}`} />
            <span>{r.label}</span>
            <bdi className="ms-auto text-[13px] text-stone">{r.text}</bdi>
          </li>
        ))}
      </ul>
    </section>
  );
}
