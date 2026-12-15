// The model list (P7-040, P7-042): which models do the work, from what ZenArch already has. Each session's
// model as its tool reports it (the session row, from the hooks or the status line sensor); each saved
// gateway (P1-095) with the model picked for it, and its full list only after the human pressed "Refresh".
// A source that gives nothing is "not recorded" with the reason. Never a key, never a full path. Pure.
import type { PublicAssistantSettings } from "./local-model.ts";
import type { SessionRow } from "./status.ts";

export const MAX_LISTED_MODELS = 200;
const MAX_TEXT = 200;

export interface ModelRow {
  /** `session:<id>` or `gateway:<id>`. */
  id: string;
  kind: "session" | "gateway";
  /** The project folder name for a session, the saved name for a gateway. */
  name: string;
  /** The gateway's loopback address. */
  address?: string;
  /** The model in use: as the session reports it, or the one picked for the gateway. */
  model?: string;
  /** The gateway's models from the last refresh. */
  models?: string[];
  /** Why nothing is recorded, when `model` and `models` are both missing. */
  reason?: string;
  ended?: boolean;
}

/** What the last "Refresh" of a gateway gave: its models, or the error text (keys already hidden). */
export type Refreshed = Readonly<Record<string, { models: readonly string[] } | { error: string }>>;

const short = (text: string): string => text.slice(0, MAX_TEXT);

function sessionRow(s: SessionRow): ModelRow {
  const row: ModelRow = { id: `session:${s.session}`, kind: "session", name: s.project ?? s.session.slice(0, 8), ended: s.ended };
  if (s.model !== undefined && s.model !== "") row.model = short(s.model);
  else row.reason = "its tool has not reported a model yet";
  return row;
}

function gatewayRow(g: PublicAssistantSettings["gateways"][number], settings: PublicAssistantSettings, refreshed: Refreshed): ModelRow {
  const row: ModelRow = { id: `gateway:${g.id}`, kind: "gateway", name: short(g.name), address: short(g.endpoint) };
  if (settings.active === g.id && settings.local.model !== "") row.model = short(settings.local.model);
  const r = Object.hasOwn(refreshed, g.id) ? refreshed[g.id] : undefined;
  if (r !== undefined && "models" in r) row.models = r.models.slice(0, MAX_LISTED_MODELS).map(short);
  if (row.model === undefined && row.models === undefined) row.reason = r !== undefined && "error" in r ? `the gateway did not answer: ${short(r.error)}` : "no model picked; press Refresh to list its models";
  return row;
}

/** One row per session, then one per saved gateway, in the order given. */
export function modelList(sessions: readonly SessionRow[], settings: PublicAssistantSettings, refreshed: Refreshed = {}): ModelRow[] {
  return [...sessions.map(sessionRow), ...settings.gateways.map((g) => gatewayRow(g, settings, refreshed))];
}
