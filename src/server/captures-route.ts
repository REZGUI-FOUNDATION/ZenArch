// The capture routes (task P6-064, design docs/design/P6-061-capture.md, "Server"). POST /api/captures keeps
// one capture: a file as the raw body (application/octet-stream, `kind` and `name` in the query, as chat
// uploads do), or a link as JSON { url, note? }. GET /api/captures lists them; GET /api/captures/<id> serves
// a file capture's bytes with its checked type: a picture to look at, a voice note or HEIC photo as a download. On the phone listener the capture comes `from` that phone.
// A phone reads folder names only, never a full path (P6-066, as P1-092 keeps those on the PC).
// The audit log gets the id, kind and size, never a name, link or content. Nothing is fetched or read.
import { AuditLog } from "../core/audit.ts";
import { CAPTURE_KINDS, type CaptureKind, CaptureError, captureFile, listCaptures, MAX_LINK, MAX_VOICE, PICTURES, readCapture, saveCaptureFile, saveCaptureLink } from "../core/captures.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { suggestProject } from "../core/capture-sort.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readCapped, reply, sameOriginWrite } from "./write.ts";

export const CAPTURES_PATH = "/api/captures";
const folderName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const ONE = /^\/api\/captures\/([0-9a-f-]{36})$/;

export function capturesRoute(home: string, clock: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    const one = ONE.exec(url.pathname);
    if (one !== null) {
      if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
      const capture = readCapture(home, one[1]);
      const file = capture === undefined ? undefined : captureFile(home, capture);
      if (capture === undefined || file === undefined || capture.mime === undefined) return reply(res, 404, { error: "no such file capture" });
      send(res, 200, capture.mime, readFileSync(file), { "content-disposition": PICTURES.includes(capture.mime) ? "inline" : `attachment; filename="${path.basename(file).slice(capture.id.length + 1).replace(/[^\w.-]/g, "_")}"`, "cache-control": "no-store" });
      return true;
    }
    if (url.pathname !== CAPTURES_PATH) return false;
    if (req.method === "GET") {
      const shown = phoneOf.has(req) ? folderName : (p: string) => p;
      return reply(res, 200, { captures: listCaptures(home).map((c) => {
        const s = c.project === undefined ? suggestProject(home, c) : undefined;
        return { ...c, ...(c.project === undefined ? {} : { project: shown(c.project) }), suggestion: s === undefined ? null : { ...s, project: shown(s.project) } };
      }) });
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    if (!sameOriginWrite(req, res)) return true;
    const phone = phoneOf.get(req);
    const from = phone === undefined ? "pc" : `phone:${phone.id}`;
    const type = (req.headers["content-type"] ?? "").toLowerCase();
    try {
      let capture;
      if (type.startsWith("application/json")) {
        const raw = await readCapped(req, MAX_LINK + 1024);
        if (raw === undefined) return reply(res, 413, { error: "a link and its note are at most 4 KiB", code: "capture-link-big" });
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw.toString("utf8"));
        } catch {
          return reply(res, 400, { error: "bad JSON" });
        }
        // `null`, a number or an array parses but is not a link: 400, never a TypeError and a 500 (#795).
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return reply(res, 400, { error: "bad JSON" });
        const b = parsed as Record<string, unknown>;
        capture = saveCaptureLink(home, b["url"], b["note"], from, clock());
      } else if (type.startsWith("application/octet-stream")) {
        const kind = url.searchParams.get("kind");
        const name = url.searchParams.get("name");
        if (kind === "link" || !(CAPTURE_KINDS as readonly (string | null)[]).includes(kind)) return reply(res, 400, { error: "kind is photo, screenshot or voice" });
        if (name === null || name.trim() === "") return reply(res, 400, { error: "name is required" });
        const bytes = await readCapped(req, MAX_VOICE);
        if (bytes === undefined) return reply(res, 413, { error: "the file is over 20 MiB", code: "capture-big" });
        capture = saveCaptureFile(home, kind as CaptureKind, name, bytes, from, clock());
      } else {
        return reply(res, 415, { error: "a file as application/octet-stream, or a link as application/json" });
      }
      new AuditLog(home).append({ actor: "board", action: "capture.add", target: capture.id, detail: { kind: capture.kind, size: capture.size ?? 0, from, level: capture.label.level } }, { at: clock() });
      return reply(res, 201, { capture });
    } catch (e) {
      if (e instanceof CaptureError) return reply(res, e.status, { error: e.message, code: e.code });
      throw e;
    }
  };
}
