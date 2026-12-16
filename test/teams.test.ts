import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { changeTeam, MAX_MEMBERS, parseTeams, readTeams, teamsLedBy } from "../src/core/teams.ts";

const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-teams-"));
const human = { kind: "human" as const };
const audit = (home: string): string => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

test("the human creates a team; the lead is a member; each change is audited", () => {
  const home = tmp();
  try {
    const id = changeTeam(home, human, { op: "create", name: " Docs ", lead: "session:l1", members: ["session:a", "session:a", "agent:co/writer"] }, new Date("2026-12-15T10:00:00Z"));
    assert.match(id, /^team-[0-9a-f]{8}$/);
    assert.deepEqual(readTeams(home)[id], { name: "Docs", lead: "session:l1", members: ["session:l1", "session:a", "agent:co/writer"], created: "2026-12-15T10:00:00.000Z" });
    changeTeam(home, human, { op: "add", id, member: "session:b" });
    changeTeam(home, human, { op: "lead", id, lead: "session:b" });
    changeTeam(home, human, { op: "remove", id, member: "session:l1" });
    changeTeam(home, human, { op: "rename", id, name: "Writers" });
    assert.deepEqual(readTeams(home)[id], { name: "Writers", lead: "session:b", members: ["session:a", "agent:co/writer", "session:b"], created: "2026-12-15T10:00:00.000Z" });
    assert.deepEqual(teamsLedBy(readTeams(home), "session:b"), [id]);
    assert.deepEqual(teamsLedBy(readTeams(home), "session:a"), []);
    assert.equal(audit(home).match(/"action":"team.change"/g)?.length, 5);
    assert.doesNotMatch(audit(home), /Writers|session:a/, "the audit keeps the team id and the change only");
    changeTeam(home, human, { op: "delete", id });
    assert.deepEqual(readTeams(home), {});
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an agent or automation source is refused and writes nothing", () => {
  const home = tmp();
  try {
    for (const source of [{ kind: "agent" as const, id: "l1" }, { kind: "automation" as const }]) {
      assert.throws(() => changeTeam(home, source, { op: "create", name: "x", lead: "session:l1" }), /only the human/);
    }
    assert.equal(existsSync(path.join(home, "control", "teams.json")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bad changes are refused", () => {
  const home = tmp();
  try {
    assert.throws(() => changeTeam(home, human, { op: "create", name: "", lead: "session:l1" }), /name/);
    assert.throws(() => changeTeam(home, human, { op: "create", name: "a\nb", lead: "session:l1" }), /name/);
    assert.throws(() => changeTeam(home, human, { op: "create", name: "x", lead: "../l1" }), /register id/);
    assert.throws(() => changeTeam(home, human, { op: "create", name: "x", lead: "session:l1", members: Array.from({ length: MAX_MEMBERS }, (_, i) => `session:m${i}`) }), /at most/);
    const id = changeTeam(home, human, { op: "create", name: "x", lead: "session:l1" });
    assert.throws(() => changeTeam(home, human, { op: "remove", id, member: "session:l1" }), /lead stays a member/);
    assert.throws(() => changeTeam(home, human, { op: "lead", id, lead: "session:outsider" }), /member of the team/);
    assert.throws(() => changeTeam(home, human, { op: "rename", id: "team-00000000", name: "y" }), /no team/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a damaged document is an error (P4-064); a bad team is left out (pure)", () => {
  const home = tmp();
  try {
    mkdirSync(path.join(home, "control"), { recursive: true });
    writeFileSync(path.join(home, "control", "teams.json"), "{ not json");
    assert.throws(() => readTeams(home), /damaged/);
    const good = { name: "A", lead: "session:l", members: ["session:l"], created: "2026-12-15T10:00:00.000Z" };
    const teams = parseTeams({ v: 1, teams: { "team-00000001": good, "team-00000002": { ...good, members: ["session:x"] }, "../x": good } });
    assert.deepEqual(Object.keys(teams), ["team-00000001"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
