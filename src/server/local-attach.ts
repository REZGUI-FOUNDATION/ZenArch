// Attachments for the local model chat (#142): the files of one message become part of its user turn.
// Text files are inlined (16000 characters each, 24000 for the whole message), images go as OpenAI
// image parts only when the settings say the model accepts images, and a PDF is refused. Only the
// newest user turn carries file content; earlier turns stay text.
import { readFileSync } from "node:fs";
import type { ChatFile } from "../core/chat.ts";
import { MAX_FILES_PER_MESSAGE, readUpload } from "../core/uploads.ts";
import type { Upload } from "../core/uploads.ts";
import type { ChatTurn } from "../core/local-model-client.ts";

export const MAX_FILE_CHARS = 16000;
export const MAX_MESSAGE_CHARS = 24000;
const TRUNCATED = "\n[truncated]";

export type Attached = { files: ChatFile[]; content: ChatTurn["content"] } | { error: string };

/** The uploads for these ids in this session, or an error sentence when an id is unknown or there are too many. */
export function resolveFiles(home: string, session: string, ids: unknown): { uploads: Upload[] } | { error: string } {
  if (ids === undefined) return { uploads: [] };
  if (!Array.isArray(ids) || ids.length > MAX_FILES_PER_MESSAGE) return { error: `files must be a list of at most ${MAX_FILES_PER_MESSAGE} upload ids` };
  const uploads: Upload[] = [];
  for (const id of ids) {
    const u = readUpload(home, session, id);
    if (u === undefined) return { error: "unknown upload id" };
    uploads.push(u);
  }
  return { uploads };
}

const cap = (s: string, n: number): string => (s.length > n ? s.slice(0, n - TRUNCATED.length) + TRUNCATED : s);

/** The content of the newest user turn: the text, plus its files as the model can take them. */
export function attachTo(text: string, uploads: Upload[], images: boolean): Attached {
  const files: ChatFile[] = uploads.map((u) => ({ id: u.id, name: u.name, size: u.size, kind: u.kind }));
  if (uploads.some((u) => u.kind === "file")) return { error: "PDF files cannot be sent to the local model; use a Claude session" };
  const pictures = uploads.filter((u) => u.kind === "image");
  if (pictures.length > 0 && !images) return { error: "this model is not set to accept images (Settings, Local model, Model accepts images)" };
  let full = text;
  for (const u of uploads) if (u.kind === "text") full += `\n\n<file name="${u.name.replace(/"/g, "'")}">\n${cap(readFileSync(u.path, "utf8"), MAX_FILE_CHARS)}\n</file>`;
  full = cap(full, MAX_MESSAGE_CHARS);
  if (pictures.length === 0) return { files, content: full };
  const parts = pictures.map((u) => ({ type: "image_url" as const, image_url: { url: `data:${u.mime};base64,${readFileSync(u.path).toString("base64")}` } }));
  return { files, content: [{ type: "text", text: full }, ...parts] };
}
