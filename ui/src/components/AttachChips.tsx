// Chips for attached files (#142): in the composer with a state and a remove button, and small ones under a sent
// message (name and size only, never a path). File names are shown as text, with dir="auto".
import { FileText, Image as ImageIcon, Paperclip, X } from "lucide-react";
import { formatBytes } from "../lib/attachments.ts";
import type { Chip, UploadInfo } from "../lib/attachments.ts";
import type { T } from "../lib/i18n.ts";
import { WaitingMark } from "./WaitingMark.tsx";
import { whyWords } from "../lib/why.ts";

function Icon({ kind }: { kind: Chip["kind"] }) {
  return kind === "image" ? <ImageIcon size={16} aria-hidden /> : kind === "text" ? <FileText size={16} aria-hidden /> : <Paperclip size={16} aria-hidden />;
}

function errorText(t: T, c: Chip): string {
  if (c.err === "failed") return t("attach.failed", { why: c.why === undefined ? "" : whyWords(c.why, t) });
  return t(c.err === "offline" ? "attach.offline" : c.err === "tooBig" ? "attach.tooBig" : c.err === "zero" ? "attach.zero" : c.err === "tooMany" ? "attach.tooMany" : "attach.badType");
}

export function ChipList({ t, chips, onRemove }: { t: T; chips: readonly Chip[]; onRemove: (key: string) => void }) {
  if (chips.length === 0) return null;
  return (
    <ul aria-label={t("attach.list")} className="mb-2 flex flex-wrap gap-2">
      {chips.map((c) => (
        <li key={c.key} className={`flex min-h-10 max-w-full items-center gap-2 rounded-lg border ps-2 text-xs ${c.state === "error" ? "border-torii" : "border-strong"}`}>
          {c.preview !== undefined ? <img src={c.preview} alt="" className="size-8 shrink-0 rounded object-cover" /> : <span className="shrink-0 text-stone"><Icon kind={c.kind} /></span>}
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className="max-w-40 truncate sm:max-w-56">{c.name}</span>
            {c.state === "error"
              ? <span role="alert" className="text-torii">{errorText(t, c)}</span>
              : <span className="inline-flex items-center gap-1 text-stone"><bdi>{formatBytes(c.size)}</bdi>
                {c.state === "uploading" ? <><WaitingMark silent size={16} label={t("wait.upload")} />{t("attach.uploading")}</> : <>{" · "}{t("attach.done")}</>}</span>}
          </span>
          <button type="button" onClick={() => onRemove(c.key)} aria-label={t("attach.remove", { name: c.name })}
            className="grid size-10 shrink-0 place-items-center rounded-e-lg text-stone outline-offset-0 hover:text-ink focus-visible:outline-2">
            <X size={14} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Small chips under a sent message. */
export function SentFiles({ t, files }: { t: T; files: readonly UploadInfo[] }) {
  return (
    <ul aria-label={t("attach.sent")} className="mt-1 flex flex-wrap justify-end gap-1.5">
      {files.map((f) => (
        <li key={f.id} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-hairline px-2 py-1 text-xs text-stone">
          <Icon kind={f.kind} />
          <span dir="auto" className="max-w-48 truncate">{f.name}</span>
          <bdi>{formatBytes(f.size)}</bdi>
        </li>
      ))}
    </ul>
  );
}
