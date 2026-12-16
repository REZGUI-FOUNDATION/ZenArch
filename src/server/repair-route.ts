// /api/policy/repair (P6-096): read and change whether ZenArch repairs outside its own folder alone in godmode.
// Under /api/policy on purpose: the fixed deny case D3 refuses a shell or web call of an agent to it. A change
// passes the shared write checks and carries `confirm: true`, set only after the human confirmed on screen.
import { outsideAlone } from "../core/repair/levels.ts";
import { readRepairOutside, RepairSettingRefused, saveRepairOutside } from "../core/repair/setting.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const REPAIR_PATH = "/api/policy/repair";

export function repairRoute(home: string, now: () => Date = () => new Date(), changed: () => void = () => undefined): Route {
  const view = () => ({ repairOutside: readRepairOutside(home), aloneNow: outsideAlone(home) });
  return async (req, res, url) => {
    if (url.pathname !== REPAIR_PATH) return false;
    if (req.method === "GET") return reply(res, 200, view());
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm the change first" });
    try {
      saveRepairOutside(home, { kind: "human", id: "board" }, b["repairOutside"], now());
      changed();
      return reply(res, 200, view());
    } catch (e) {
      return reply(res, e instanceof RepairSettingRefused ? 409 : 400, { error: (e as Error).message });
    }
  };
}
