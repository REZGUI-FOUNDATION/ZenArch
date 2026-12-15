// Where labels come from (task P4-029, design docs/design/P4-004-sensitivity.md). Rules only, never a model:
// - a secret-scanner hit makes any text S3 (the reason names the kinds, never the secret);
// - uploads, file contents and chat text are S2;
// - what a plugin emits carries the level its manifest declares;
// - anything else is S1 (internal).
import type { Manifest } from "./manifest.ts";
import { highest, type Label } from "./sensitivity.ts";
import { redact } from "../sensors/secrets.mjs";

export type ContentKind = "upload" | "file" | "chat" | "status";

const BASE: Record<ContentKind, Label> = {
  upload: { level: "S2", reason: "upload" },
  file: { level: "S2", reason: "file contents" },
  chat: { level: "S2", reason: "chat text" },
  status: { level: "S1", reason: "status" },
};

/** The label of one piece of text: S3 when the secret scanner finds anything, else the level of its kind. */
export function labelText(text: string, kind: ContentKind): Label {
  const kinds = Object.keys(redact(text).found).sort();
  if (kinds.length > 0) return { level: "S3", reason: `secret: ${kinds.join(", ")}` };
  return BASE[kind];
}

/** The label of several texts of one kind together: the highest of the parts. */
export function labelTexts(texts: readonly string[], kind: ContentKind): Label {
  return texts.length === 0 ? BASE[kind] : highest(texts.map((t) => labelText(t, kind)));
}

/** The label of what a plugin emits: the sensitivity its manifest declares. */
export function labelOfPlugin(manifest: Pick<Manifest, "name" | "sensitivity">): Label {
  return { level: manifest.sensitivity, reason: `plugin ${manifest.name}` };
}
