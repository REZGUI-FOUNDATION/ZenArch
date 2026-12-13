// GET /api/report.md and GET /api/about (#111). Read only, behind the same token guard as every /api route.
// /api/report.md is the situation report as Markdown (for the "Copy report" button). /api/about gives
// only the ZenArch version, the OS and the Node version (for the "Report a problem" button); it never
// carries paths, sessions or prompts.
import { readFileSync } from "node:fs";
import { release } from "node:os";
import { sitrepMarkdown } from "../core/sitrep.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { currentSitrep } from "./source.ts";

export interface About {
  version: string;
  os: string;
  node: string;
}

function packageVersion(): string {
  const file = new URL("../../package.json", import.meta.url);
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
}

export function aboutView(): About {
  return { version: packageVersion(), os: `${process.platform} ${release()}`, node: process.versions.node };
}

export function reportRoute(home: string): Route {
  return (_req, res, url) => {
    if (url.pathname === "/api/report.md") {
      send(res, 200, "text/markdown; charset=utf-8", sitrepMarkdown(currentSitrep(home)));
      return true;
    }
    if (url.pathname === "/api/about") {
      send(res, 200, "application/json; charset=utf-8", JSON.stringify(aboutView()));
      return true;
    }
    return false;
  };
}
