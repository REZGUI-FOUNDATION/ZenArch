// The files attached to the message being written (#142), kept per target (a session or the local model).
// Each file is uploaded at once; the chip shows the state. Images up to 2 MiB get a preview read with
// FileReader (the page CSP allows data: images only, so no object URLs).
import { useCallback, useState } from "react";
import { checkFile, PREVIEW_MAX, room, uploadFile } from "../lib/attachments.ts";
import type { Chip } from "../lib/attachments.ts";

let counter = 0;

function preview(file: File): Promise<string | undefined> {
  return new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(typeof r.result === "string" ? r.result : undefined);
    r.onerror = () => done(undefined);
    r.readAsDataURL(file);
  });
}

export interface Attachments {
  chips: Chip[];
  add: (files: File[]) => void;
  remove: (key: string) => void;
  clear: () => void;
}

/** `scope` names the chips (the draft key); `session` is where the files are stored on the server. */
export function useAttachments(scope: string, session: string): Attachments {
  const [all, setAll] = useState<Record<string, Chip[]>>({});
  const patch = useCallback((s: string, key: string, change: Partial<Chip>) => {
    setAll((a) => ({ ...a, [s]: (a[s] ?? []).map((c) => (c.key === key ? { ...c, ...change } : c)) }));
  }, []);

  const add = (files: File[]): void => {
    let free = room(all[scope] ?? []);
    const fresh: Chip[] = [];
    const todo: { chip: Chip; file: File }[] = [];
    for (const file of files) {
      const key = `a${++counter}`;
      const verdict = checkFile(file);
      const base = { key, name: file.name, size: file.size, kind: verdict.ok ? verdict.kind : undefined };
      if (!verdict.ok) fresh.push({ ...base, state: "error", err: verdict.reason });
      else if (free <= 0) fresh.push({ ...base, state: "error", err: "tooMany" });
      else { free--; const chip: Chip = { ...base, state: "uploading" }; fresh.push(chip); todo.push({ chip, file }); }
    }
    if (fresh.length === 0) return;
    setAll((a) => ({ ...a, [scope]: [...(a[scope] ?? []), ...fresh] }));
    for (const { chip, file } of todo) {
      if (chip.kind === "image" && file.size <= PREVIEW_MAX) void preview(file).then((p) => { if (p !== undefined) patch(scope, chip.key, { preview: p }); });
      void uploadFile(session, file).then((r) => {
        if (r.ok) patch(scope, chip.key, { state: "done", id: r.upload.id });
        else patch(scope, chip.key, { state: "error", err: r.why === undefined ? "offline" : "failed", ...(r.why !== undefined ? { why: r.why } : {}) });
      });
    }
  };
  const remove = (key: string): void => setAll((a) => ({ ...a, [scope]: (a[scope] ?? []).filter((c) => c.key !== key) }));
  const clear = (): void => setAll((a) => ({ ...a, [scope]: [] }));
  return { chips: all[scope] ?? [], add, remove, clear };
}
