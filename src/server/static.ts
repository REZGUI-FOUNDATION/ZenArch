// Safe file serving for the UI build (part 1.8, #61). Read only, no directory listing,
// nothing outside the root: encoded "..", absolute paths, hidden files and links out are refused.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { resolveInside } from "../core/paths.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

const TYPES: Readonly<Record<string, string>> = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
});

/** The file under root for a URL path, or undefined when it must not be served. */
export function staticFile(root: string, pathname: string): string | undefined {
  let rel: string;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    // silent: a path that cannot be decoded is answered as not found
    return undefined;
  }
  if (rel.includes("\\") || rel.includes("\0")) return undefined;
  const parts = rel.split("/").filter((p) => p !== "");
  if (parts.some((p) => p === ".." || p.startsWith(".") || p.includes(":"))) return undefined;
  if (parts.length === 0) parts.push("index.html");
  let file: string;
  try {
    file = resolveInside(root, parts.join("/"));
  } catch {
    // silent: a path outside the folder is answered as not found
    return undefined;
  }
  if (!existsSync(file) || !statSync(file).isFile()) return undefined;
  return file;
}

/** A route that serves files from root; it passes on anything it does not find. */
export function staticRoute(root: string): Route {
  return (_req, res, url) => {
    if (!existsSync(root)) return false;
    const file = staticFile(root, url.pathname);
    if (file === undefined) return false;
    const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    send(res, 200, type, readFileSync(file));
    return true;
  };
}
