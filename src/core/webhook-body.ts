// What ZenArch keeps of an incoming webhook body (task P6-048, design docs/design/P6-040-webhooks.md, "What is kept").
// Pure: the body passes the secret scanner, each hit replaced; the result is labelled S3 if anything
// was found, else S2 (data from outside), then cut at 16 KiB. The size is the size received.
import { redact } from "../sensors/secrets.mjs";
import type { Label } from "./sensitivity.ts";

export const MAX_KEPT_BYTES = 16 * 1024;

export interface KeptBody { body: string; size: number; label: Label; cut: boolean }

/** The longest start of `text` that fits in `max` UTF-8 bytes, never splitting a character. */
function cutBytes(text: string, max: number): string {
  if (Buffer.byteLength(text, "utf8") <= max) return text;
  let out = "";
  let bytes = 0;
  for (const ch of text) {
    const n = Buffer.byteLength(ch, "utf8");
    if (bytes + n > max) break;
    out += ch;
    bytes += n;
  }
  return out;
}

/** The body as it may be written to the journal: redacted, labelled, cut. Redaction comes first,
 *  so a cut never leaves half a secret behind. */
export function keptBody(text: string): KeptBody {
  const { text: clean, found } = redact(text);
  const kinds = Object.keys(found).sort();
  const label: Label = kinds.length > 0 ? { level: "S3", reason: `secret: ${kinds.join(", ")}` } : { level: "S2", reason: "webhook body" };
  const body = cutBytes(clean, MAX_KEPT_BYTES);
  return { body, size: Buffer.byteLength(text, "utf8"), label, cut: body.length < clean.length };
}
