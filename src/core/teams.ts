// Teams (P7-002, P7-005): named groups of register agents with one lead, in the control document `teams.json`
// as { v: 1, teams: { <team id>: { name, lead, members, created } } }. Only the human changes a team, and each
// change is audited (`team.change`, the team id and the change, nothing else). A team never grants "may
// lead" (P3-025); it only narrows whom a team lead may hand work to (P7-004). A wrong-shaped document means no team.
import { randomBytes } from "node:crypto";
import { AuditLog } from "./audit.ts";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const TEAMS_DOC = "teams";
export const MAX_TEAMS = 100;
export const MAX_MEMBERS = 50;
export const MAX_TEAM_NAME = 60;
const TEAM_ID = /^team-[0-9a-f]{8}$/;
/** A register id, as in leads.ts. */
const REGISTER_ID = /^(session:[A-Za-z0-9-]{1,100}|agent:[^\s/]{1,200}\/[^\s]{1,200})$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface Team { name: string; lead: string; members: string[]; created: string }

export type TeamChange =
  | { op: "create"; name: unknown; lead: unknown; members?: unknown }
  | { op: "rename"; id: unknown; name: unknown }
  | { op: "add"; id: unknown; member: unknown }
  | { op: "remove"; id: unknown; member: unknown }
  | { op: "lead"; id: unknown; lead: unknown }
  | { op: "delete"; id: unknown };

const isName = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.trim().length <= MAX_TEAM_NAME && !CONTROL.test(v);
const isMember = (v: unknown): v is string => typeof v === "string" && REGISTER_ID.test(v);

function checkTeam(v: unknown): Team | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const t = v as Record<string, unknown>;
  const members = t["members"];
  if (!isName(t["name"]) || !isMember(t["lead"]) || typeof t["created"] !== "string" || !Array.isArray(members)) return undefined;
  if (members.length > MAX_MEMBERS || !members.every(isMember) || !members.includes(t["lead"])) return undefined;
  return { name: t["name"].trim(), lead: t["lead"], members: [...new Set(members as string[])], created: t["created"] };
}

/** The teams of a parsed document; a team that does not check is left out. Pure. */
export function parseTeams(doc: unknown): Record<string, Team> {
  const teams = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>)["teams"] : undefined;
  if (typeof teams !== "object" || teams === null || Array.isArray(teams)) return {};
  const out: Record<string, Team> = {};
  for (const [id, t] of Object.entries(teams).slice(0, MAX_TEAMS)) {
    const team = TEAM_ID.test(id) ? checkTeam(t) : undefined;
    if (team !== undefined) out[id] = team;
  }
  return out;
}

export function readTeams(home: string): Record<string, Team> {
  return parseTeams(readDoc(home, TEAMS_DOC));
}

/** The ids of the teams an agent leads. Pure. */
export function teamsLedBy(teams: Readonly<Record<string, Team>>, id: string): string[] {
  return Object.entries(teams).filter(([, t]) => t.lead === id).map(([k]) => k);
}

function team(teams: Record<string, Team>, id: unknown): Team {
  if (typeof id !== "string" || !Object.hasOwn(teams, id)) throw new Error("no team with this id");
  return teams[id]!;
}

/** Apply one change; only the human may. Returns the team id. Every change is audited. */
export function changeTeam(home: string, source: Source, change: TeamChange, now: Date = new Date()): string {
  if (source.kind !== "human") throw new Error("only the human changes a team");
  const teams = readTeams(home);
  let id: string;
  if (change.op === "create") {
    if (!isName(change.name)) throw new Error(`the name is 1 to ${MAX_TEAM_NAME} characters on one line`);
    if (!isMember(change.lead)) throw new Error("the lead is a register id");
    const extra = change.members ?? [];
    if (!Array.isArray(extra) || !extra.every(isMember)) throw new Error("the members are register ids");
    const members = [...new Set([change.lead, ...(extra as string[])])];
    if (members.length > MAX_MEMBERS) throw new Error(`at most ${MAX_MEMBERS} members`);
    if (Object.keys(teams).length >= MAX_TEAMS) throw new Error(`at most ${MAX_TEAMS} teams`);
    id = `team-${randomBytes(4).toString("hex")}`;
    teams[id] = { name: change.name.trim(), lead: change.lead, members, created: now.toISOString() };
  } else {
    const t = team(teams, change.id);
    id = change.id as string;
    if (change.op === "rename") {
      if (!isName(change.name)) throw new Error(`the name is 1 to ${MAX_TEAM_NAME} characters on one line`);
      t.name = change.name.trim();
    } else if (change.op === "add") {
      if (!isMember(change.member)) throw new Error("the member is a register id");
      if (!t.members.includes(change.member)) {
        if (t.members.length >= MAX_MEMBERS) throw new Error(`at most ${MAX_MEMBERS} members`);
        t.members.push(change.member);
      }
    } else if (change.op === "remove") {
      if (change.member === t.lead) throw new Error("the lead stays a member; change the lead first");
      t.members = t.members.filter((m) => m !== change.member);
    } else if (change.op === "lead") {
      if (!isMember(change.lead) || !t.members.includes(change.lead)) throw new Error("the lead is a member of the team");
      t.lead = change.lead;
    } else if (change.op === "delete") delete teams[id];
    else throw new Error("unknown change");
  }
  const doc = { v: 1, teams };
  writeDoc(home, TEAMS_DOC, doc);
  new AuditLog(home).append({ actor: "board", action: "team.change", target: id, detail: { op: change.op } }, { at: now });
  return id;
}
