// POST /api/chat/upload and /api/chat/uploads/clear (#142): chat attachments. The body of an upload is the
// raw file; the session and the name travel in the query. The token, Host and Origin checks ran in http.ts;
// sameOriginWrite repeats the same-origin check, then the size and type checks here decide. The browser
// gets the id, name, size, kind and mime back, never the path. The audit log gets ids and sizes, never a
// name or content.
import { AuditLog } from "../core/audit.ts";
import { isValidSessionId } from "../core/chat.ts";
import { clearUploads, MAX_UPLOAD, publicUpload, saveUpload, UploadError } from "../core/uploads.ts";
import type { Route } from "./http.ts";
import { readCapped, readJsonWrite, reply, sameOriginWrite } from "./write.ts";

export const UPLOAD_PATH = "/api/chat/upload";
export const CLEAR_PATH = "/api/chat/uploads/clear";

export function uploadRoute(home: string): Route {
  let audit: AuditLog | undefined;
  const log = (input: { action: string; target: string; detail: unknown }): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", ...input });
  };
  return async (req, res, url) => {
    if (url.pathname === CLEAR_PATH) {
      if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
      const body = await readJsonWrite(req, res);
      if (body === undefined) return true;
      const session = (typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {})["session"];
      if (session !== undefined && !isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
      const removed = clearUploads(home, session);
      log({ action: "chat.uploads.clear", target: session ?? "all", detail: { removed } });
      return reply(res, 200, { removed });
    }
    if (url.pathname !== UPLOAD_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if (!sameOriginWrite(req, res)) return true;
    if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/octet-stream")) return reply(res, 415, { error: "application/octet-stream only" });
    const session = url.searchParams.get("session");
    const name = url.searchParams.get("name");
    if (!isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
    if (name === null || name.trim() === "") return reply(res, 400, { error: "name is required" });
    const bytes = await readCapped(req, MAX_UPLOAD);
    if (bytes === undefined) return reply(res, 413, { error: "file over 10 MiB" });
    try {
      const upload = saveUpload(home, session, name, bytes);
      log({ action: "chat.upload", target: session, detail: { upload: upload.id, size: upload.size, kind: upload.kind } });
      return reply(res, 201, { upload: publicUpload(upload) });
    } catch (e) {
      if (e instanceof UploadError) return reply(res, e.status, { error: e.message });
      throw e;
    }
  };
}
