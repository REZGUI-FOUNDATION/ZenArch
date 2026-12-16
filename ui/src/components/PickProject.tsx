// The question "which project is it for?" of a capture (P6-066, P6-122): after keeping one, and later from the list.
// ZenArch only suggests; nothing is put anywhere before the human presses the button.
import { useState } from "react";
import { sortInto } from "../lib/capture.ts";
import type { ProjectChoice } from "../lib/capture.ts";
import type { T } from "../lib/i18n.ts";
import { whyWords } from "../lib/why.ts";

const field = "min-h-11 w-full rounded-md border border-strong bg-paper px-3 text-ink";
const primary = "min-h-12 flex-1 rounded-md bg-ink px-4 font-semibold text-paper active:scale-[0.97] disabled:opacity-50";
const OTHER = "\u0000other"; // never a folder name

interface Props { id: string; suggested: boolean; choices: ProjectChoice[]; /** The words above the question and on the button that changes nothing. */ intro?: string; later: string; onKept: () => void; onDone: () => void; t: T }

export function PickProject({ id, suggested, choices, intro, later, onKept, onDone, t }: Props) {
  const [pick, setPick] = useState(suggested ? choices[0]?.value : choices.length === 0 ? OTHER : undefined);
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string>();
  const project = pick === OTHER ? other.trim() : pick ?? "";
  const save = async () => {
    setBusy(true);
    const r = await sortInto(id, project);
    setBusy(false);
    if (!r.ok) return setWhy(r.why);
    onKept();
    onDone();
  };
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {intro !== undefined && <p role="status">{intro}</p>}
      <fieldset>
        <legend className="mb-2 font-semibold">{t("capture.which")}</legend>
        <div className="flex flex-wrap gap-2">
          {[...choices, { value: OTHER, label: t("capture.other") }].map((c, i) => (
            <label key={c.value} className={`flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-torii ${c.value === pick ? "border-ink bg-ink text-paper" : "border-strong"}`}>
              <input type="radio" name="project" className="sr-only" checked={c.value === pick} autoFocus={i === 0} onChange={() => setPick(c.value)} />
              <bdi className="truncate">{c.label}</bdi>{suggested && i === 0 && <span className="text-xs opacity-80">{t("capture.suggested")}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      {pick === OTHER && <input type="text" aria-label={t("capture.other")} dir="auto" maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} className={field} />}
      {why !== undefined && <p role="alert" className="text-sm text-torii">{t("capture.sortFailed", { why: whyWords(why, t) })}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || project === ""} className={primary}>{t("capture.sort")}</button>
        <button type="button" onClick={onDone} className="min-h-12 flex-1 rounded-md border border-strong px-4 active:scale-[0.97]">{later}</button>
      </div>
    </form>
  );
}
