// The capture button of the phone layout (P6-066, board Q6: the human sorts, ZenArch suggests): one tap opens it, one
// choice keeps a photo, an image, a voice note or a link. Then the human picks its project; the suggestion is already
// chosen and nothing is put anywhere before the human presses the button. "Kept" shows only after the server said so.
import { Camera, Image, Mic, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { CAPTURE_ACCEPT, keepFile, keepLink, MAX_MIB, projectChoices, sortInto, suggestionFor } from "../lib/capture.ts";
import type { FileCapture, Kept, ProjectChoice } from "../lib/capture.ts";
import type { T } from "../lib/i18n.ts";
import { Dialog } from "./Dialog.tsx";

const row = "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-md border border-strong px-4 transition-transform duration-150 active:scale-[0.97] motion-reduce:transition-none has-focus-visible:outline-2 has-focus-visible:outline-torii";
const field = "min-h-11 w-full rounded-md border border-strong bg-paper px-3 text-ink";
const primary = "min-h-12 flex-1 rounded-md bg-ink px-4 font-semibold text-paper active:scale-[0.97] disabled:opacity-50";
const FILES: { kind: FileCapture; icon: typeof Camera }[] = [{ kind: "photo", icon: Camera }, { kind: "screenshot", icon: Image }, { kind: "voice", icon: Mic }];

interface Props { /** Project names of the sessions, for the choice. */ projects: readonly (string | undefined)[]; /** Something was kept or sorted: read the inbox again. */ onKept: () => void; t: T }

export function CaptureButton({ projects, onKept, t }: Props) {
  const [open, setOpen] = useState(false);
  const button = "grid size-11 shrink-0 place-items-center rounded-full border border-hairline bg-raised active:scale-[0.97]";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t("capture.open")} aria-haspopup="dialog" className={button}><Plus size={20} strokeWidth={1.75} aria-hidden /></button>
      {open && <Dialog title={t("capture.open")} closeLabel={t("capture.close")} onClose={() => setOpen(false)}><Sheet projects={projects} onKept={onKept} onDone={() => setOpen(false)} t={t} /></Dialog>}
    </>
  );
}

function Sheet({ projects, onKept, onDone, t }: Props & { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string>();
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [kept, setKept] = useState<{ id: string; suggested: boolean; choices: ProjectChoice[] }>();
  const running = useRef(false); // one at a time, even for two taps before the next draw

  const keep = async (work: () => Promise<Kept>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setWhy(undefined);
    const r = await work();
    if (r.ok) {
      onKept();
      const suggested = await suggestionFor(r.id);
      setKept({ id: r.id, suggested: suggested !== undefined, choices: projectChoices(suggested, projects) });
    } else setWhy(t("capture.failed", { why: r.why }));
    setBusy(false);
    running.current = false;
  };
  const file = (kind: FileCapture, f: File | undefined) => {
    if (f === undefined) return;
    if (f.size > MAX_MIB[kind] * 1024 * 1024) setWhy(t("capture.tooBig", { n: MAX_MIB[kind] }));
    else void keep(() => keepFile(kind, f));
  };
  if (kept !== undefined) return <PickProject {...kept} onKept={onKept} onDone={onDone} t={t} />;
  return (
    <div className="flex flex-col gap-2">
      {FILES.map(({ kind, icon: Icon }) => (
        <label key={kind} className={`${row} ${busy ? "opacity-50" : ""}`}>
          <Icon size={20} strokeWidth={1.75} className="shrink-0 text-stone" aria-hidden />{t(`capture.${kind}`)}
          <input type="file" className="sr-only" accept={CAPTURE_ACCEPT[kind]} disabled={busy} {...(kind === "photo" ? { capture: "environment" as const } : {})}
            onChange={(e) => { file(kind, e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      ))}
      <form className="mt-3 flex flex-col gap-2 border-t border-hairline pt-4" onSubmit={(e) => { e.preventDefault(); void keep(() => keepLink(url, note)); }}>
        <h3 className="font-semibold">{t("capture.link")}</h3>
        <label className="flex flex-col gap-1 text-sm">{t("capture.url")}<input type="url" required dir="ltr" maxLength={2000} value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1 text-sm">{t("capture.note")}<input type="text" dir="auto" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={field} /></label>
        <button type="submit" disabled={busy || url.trim() === ""} className={`${primary} mt-1`}>{t("capture.keep")}</button>
      </form>
      {busy && <p role="status" className="text-sm text-stone">{t("capture.keeping")}</p>}
      {why !== undefined && <p role="alert" className="text-sm text-torii">{why}</p>}
    </div>
  );
}

const OTHER = "\u0000other"; // never a folder name

function PickProject({ id, suggested, choices, onKept, onDone, t }: { id: string; suggested: boolean; choices: ProjectChoice[]; onKept: () => void; onDone: () => void; t: T }) {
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
      <p role="status">{t("capture.kept")}</p>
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
      {why !== undefined && <p role="alert" className="text-sm text-torii">{t("capture.sortFailed", { why })}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || project === ""} className={primary}>{t("capture.sort")}</button>
        <button type="button" onClick={onDone} className="min-h-12 flex-1 rounded-md border border-strong px-4 active:scale-[0.97]">{t("capture.later")}</button>
      </div>
    </form>
  );
}
