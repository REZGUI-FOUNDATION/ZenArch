// Kit case: the interactive agent session adapter (Claude Code). Runs the real status fold on the recorded journal
// (test/fixtures/status/), the real hook sensor on a payload with a secret, and the real line reader on a cut file.
import { mkdtempSync, readFileSync, rmSync, appendFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readNew } from "../../src/adapters/claude-code/cursor.ts";
import type { JournalRecord } from "../../src/core/journal.ts";
import { foldStatus } from "../../src/core/status.ts";
import { buildEvent } from "../../src/sensors/observe.mjs";
import { check, leaks, must, PROBE } from "./common.ts";
import type { AdapterCase } from "./common.ts";

const DIR = new URL("../../test/fixtures/", import.meta.url);
const lines = (rel: string): string[] => readFileSync(new URL(rel, DIR), "utf8").split("\n").map((l) => l.trimEnd()).filter((l) => l !== "");
const records = (rel: string): JournalRecord[] => lines(rel).map((l) => JSON.parse(l) as JournalRecord);
const RECORDED = ["busy-day", "stop-and-subagent", "session-start"];
const at = (r: JournalRecord[]): Date => new Date(Date.parse(r[r.length - 1]!.ts) + 1000);

export const claudeCode: AdapterCase = {
  id: "claude-code",
  async run() {
    const busy = records("status/busy-day.jsonl");
    const rows = foldStatus(busy, at(busy));
    return [
      await check("sessions", () => { must(rows.length > 0, "no session found"); return `${rows.length} sessions in the recorded journal of a real PC`; }),
      await check("events", () => {
        const n = RECORDED.reduce((sum, f) => sum + records(`status/${f}.jsonl`).length, 0);
        must(n > 0 && busy.every((r) => r.type.startsWith("hook.") && r.source === "claude-code"), "a recorded line is not a hook event");
        return `${n} recorded hook events read`;
      }),
      await check("cut", () => {
        const dir = mkdtempSync(path.join(tmpdir(), "zen-kit-cc-"));
        try {
          const file = path.join(dir, "s.jsonl");
          const all = lines("status/session-start.jsonl");
          writeFileSync(file, `${all.join("\n")}\n${all[0]!.slice(0, 40)}`);
          const first = readNew(file, undefined);
          must(first.lines.length === all.length, `a cut last line was read as a line (${first.lines.length} of ${all.length})`);
          appendFileSync(file, `${all[0]!.slice(40)}\n`);
          const second = readNew(file, first.cursor);
          must(second.lines.length === 1 && second.lines[0]!.text === all[0], "the cut line was not completed once its end came");
          return "a cut last line waits and is read whole when its end comes";
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }),
      await check("repeat", () => {
        const fix = records("status/session-start.jsonl");
        const base = foldStatus(fix, at(fix));
        const shape = (r: ReturnType<typeof foldStatus>) => JSON.stringify(r.map((x) => [x.session, x.state, x.ended, x.needsYou?.reason ?? null]).sort());
        must(shape(foldStatus([...fix, ...fix], at(fix))) === shape(base), "a repeated record changed a state");
        must(shape(foldStatus([...fix].reverse(), at(fix))) === shape(base), "records out of order changed a state or a session");
        return "repeated and reversed records keep the same sessions, states and decisions";
      }),
      await check("states", () => {
        for (const f of RECORDED) {
          const r = records(`status/${f}.jsonl`);
          const want = JSON.parse(readFileSync(new URL(`status/${f}.expected.json`, DIR), "utf8")) as unknown;
          must(JSON.stringify(foldStatus(r, at(r))) === JSON.stringify(want), `${f}: the states are not the reviewed ones`);
        }
        return `${RECORDED.length} recorded slices fold to their reviewed states`;
      }),
      await check("secret", () => {
        const raw = JSON.stringify({ hook_event_name: "PostToolUse", session_id: "sk", tool_name: "Bash", tool_input: { command: `curl -H "Authorization: Bearer ${PROBE}" x`, api_key: PROBE }, tool_response: { stdout: PROBE } });
        const built = buildEvent(raw, false);
        must(!leaks(built.data), "a token in the tool input or output reaches the journal line");
        return "the hook sensor redacts tokens before anything is written";
      }),
      await check("decision", () => {
        const fix = records("adapter-kit/claude-code-decision.jsonl");
        const row = foldStatus(fix, at(fix))[0];
        must(row?.needsYou?.reason === "permission" && row.needsYou.tool === "Bash" && row.state !== "idle", "a permission request is not kept as a decision");
        must(foldStatus([...fix].slice(0, 2), at(fix))[0]?.needsYou === undefined, "a decision appeared with no request");
        return "a permission request stays a decision for the human, and the session keeps its state";
      }),
    ];
  },
};
