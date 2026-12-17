// The tools already on this computer (P6-144, design docs/design/P6-139-nothing-silent.md part 2). Four writes, all
// from the PC's own page (never the phone's list), all through readJsonWrite:
//   POST /api/tools/search   look for every known tool (address, command, folder; see core/tool-discovery.ts)
//   POST /api/tools/add      { address } or { folder }: check one thing by hand and answer with the same row
//   POST /api/tools/connect  { id }: turn the adapter on at the address that answered; nothing connects by itself
//   POST /api/tools/hide     { id, hidden }: keep a result out of the list
// The audit keeps counts and ids only: no address, no folder, no company name. A failure of the search is ZEN-CONN-04,
// a tool that refuses is ZEN-CONN-03 (problem-log.ts). The list of hidden results is in the home (core/tool-store.ts).
import { AuditLog } from "../core/audit.ts";
import { reportProblem } from "../core/problem-log.ts";
import { checkAddress, checkFolder, NotFound, searchTools } from "../core/tool-discovery.ts";
import type { SearchOptions, ToolRow } from "../core/tool-discovery.ts";
import { TOOL_SPECS } from "../core/tool-signs.ts";
import { hideTool, readTools, saveToolAddress } from "../core/tool-store.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const TOOLS_PATHS = ["/api/tools/search", "/api/tools/add", "/api/tools/connect", "/api/tools/hide"] as const;

export interface ToolsDeps {
  /** What the search looks at; tests give fake places. */
  options?: SearchOptions;
  /** Turn the adapter of this tool on for this address. Absent: the tool cannot be connected here. */
  connect?: (id: string, address: string) => Promise<void>;
}

const asObject = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export function toolsRoute(home: string, deps: ToolsDeps = {}): Route {
  let audit: AuditLog | undefined;
  const log = (action: string, target: string, detail: unknown): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action, target, detail });
  };
  const withHidden = (rows: ToolRow[]): (ToolRow & { hidden: boolean })[] => {
    const hidden = new Set(readTools(home).hidden);
    return rows.map((r) => ({ ...r, hidden: hidden.has(r.id) }));
  };
  const counts = (rows: ToolRow[]): { found: number; ready: number } => ({ found: rows.filter((r) => r.found !== "absent").length, ready: rows.filter((r) => r.state === "ready" && !r.connected).length });

  return async (req, res, url) => {
    const p = url.pathname;
    if (!(TOOLS_PATHS as readonly string[]).includes(p)) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = asObject(body);
    try {
      if (p === "/api/tools/search") {
        const rows = await searchTools(deps.options);
        log("tools.search", "tools", counts(rows));
        return reply(res, 200, { tools: withHidden(rows) });
      }
      if (p === "/api/tools/add") {
        const address = b["address"];
        const folder = b["folder"];
        if ((typeof address === "string") === (typeof folder === "string")) return reply(res, 400, { error: "give an address or a folder, not both" });
        try {
          const row = typeof address === "string" ? await checkAddress(address, deps.options) : await checkFolder(folder as string, deps.options);
          hideTool(home, row.id, false);
          log("tools.add", row.id, { by: typeof address === "string" ? "address" : "folder", found: true });
          return reply(res, 200, { tool: withHidden([row])[0] });
        } catch (e) {
          if (!(e instanceof NotFound)) throw e;
          log("tools.add", "none", { by: typeof address === "string" ? "address" : "folder", found: false });
          return reply(res, 404, { error: e.message, code: "ZEN-CONN-04" });
        }
      }
      const id = b["id"];
      if (typeof id !== "string" || !TOOL_SPECS.some((s) => s.id === id)) return reply(res, 400, { error: "id is the id of a known tool" });
      if (p === "/api/tools/hide") {
        if (typeof b["hidden"] !== "boolean") return reply(res, 400, { error: "hidden is true or false" });
        hideTool(home, id, b["hidden"]);
        log("tools.hide", id, { hidden: b["hidden"] });
        return reply(res, 200, { id, hidden: b["hidden"] });
      }
      return await connect(id, b["address"]);
    } catch {
      reportProblem("ZEN-CONN-04", { part: "tools" });
      return reply(res, 500, { error: "the search stopped", code: "ZEN-CONN-04" });
    }

    async function connect(id: string, given: unknown): Promise<true> {
      if (id === "claude-code") return reply(res, 400, { error: "Claude Code connects through its own card, which shows the plan first" });
      const row = (await searchTools(deps.options)).find((r) => r.id === id);
      if (row === undefined || row.found === "absent" || !row.supported) return reply(res, 409, { error: "this tool is not found or has no adapter yet", code: "ZEN-CONN-03" });
      if (row.connected) return reply(res, 200, { tool: withHidden([row])[0] });
      if (row.state !== "ready" || row.address === undefined || (typeof given === "string" && given !== row.address) || deps.connect === undefined) {
        reportProblem("ZEN-CONN-03", { part: id });
        return reply(res, 409, { error: row.needs ?? "it is not ready to connect", code: "ZEN-CONN-03", tool: withHidden([row])[0] });
      }
      try {
        await deps.connect(id, row.address);
      } catch {
        reportProblem("ZEN-CONN-03", { part: id });
        return reply(res, 502, { error: "the tool did not accept the connection", code: "ZEN-CONN-03" });
      }
      saveToolAddress(home, id, row.address);
      log("tools.connect", id, {});
      return reply(res, 200, { tool: withHidden([{ ...row, connected: true }])[0] });
    }
  };
}
