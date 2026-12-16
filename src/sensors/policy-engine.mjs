// The policy engine (P2-032, contract docs/design/P2-030-policy-engine.md): one pure function, a request
// and the settings in, `{ decision, level, kind, rule, why }` out. No file, clock or network access; the caller
// passes everything. Zero dependencies, so the policy hook runs it with `node` alone and the server imports the
// same code. It is core: no plugin can replace or wrap it.
import { resolveAutonomy } from "./autonomy-rules.mjs";
import { fixedDeny } from "./deny-list.mjs";
import { HALT_MESSAGE } from "./policy-settings.mjs";
import { classify, normPath } from "./risk.mjs";
import { runsLater } from "./runs-later.mjs";
import { classifyShell } from "./shell-risk.mjs";

/** Kinds that still ask in godmode (board answer 3). */
export const GODMODE_ASKS = Object.freeze(["spend", "change-security-settings", "change-autonomy"]);

/** The text a remembered approval and a personal deny entry compare: the command, path, address or query. */
export function commandText(tool, input) {
  if (input === null || typeof input !== "object") return "";
  for (const key of ["command", "file_path", "notebook_path", "url", "query", "path", "pattern"]) if (typeof input[key] === "string") return input[key];
  try {
    return JSON.stringify(input);
  } catch {
    return "";
  }
}

/** True when a personal deny entry `{ tool?, text }` matches: the same tool (if named) and its text inside the command. */
export function personalMatch(entry, tool, text) {
  if (entry === null || typeof entry !== "object" || typeof entry.text !== "string" || entry.text.trim() === "") return false;
  if (typeof entry.tool === "string" && entry.tool !== "" && entry.tool !== tool) return false;
  return text.toLowerCase().includes(entry.text.trim().toLowerCase());
}

const out = (decision, c, rule, why) => ({ decision, level: c.level, kind: c.kind, rule, why });

/**
 * Decide one request. `request`: `{ source, agent, project, trusted, mode, tool, input, cwd, home, data? }`.
 * `settings`: `{ autonomy?: rules, approvals?: [{ id, project, tool, command }], deny?: [{ tool?, text }], spend?: tool names, halted?: boolean, stops?: { [agent]: reason } }`.
 */
export function evaluate(request, settings = {}) {
  const req = request ?? {};
  const tool = typeof req.tool === "string" ? req.tool : "";
  const text = commandText(tool, req.input);
  const c = classify({ tool, input: req.input, cwd: req.cwd, home: req.home }, { spend: settings.spend ?? [], shell: classifyShell });

  // 1. The fixed deny list.
  const fixed = fixedDeny({ ...req, tool });
  if (fixed) return { decision: "deny", level: "L4", kind: c.kind, rule: fixed.id, why: `Refused: ${fixed.why}. No mode or setting lifts this.` };

  // The emergency stop (P2-051): every new action is denied in both modes until the human resumes.
  if (settings.halted === true) return { decision: "deny", level: c.level, kind: c.kind, rule: "halt", why: HALT_MESSAGE };

  // A stop budget (P4-041): the session is over a budget the human set, so its next request is refused. It only
  // adds a refusal; it can never allow anything. The server writes the stops, the hook reads them.
  const stop = settings.stops?.[req.agent] ?? settings.stops?.[`session:${req.agent}`];
  if (typeof stop === "string" && stop !== "") return { decision: "deny", level: c.level, kind: c.kind, rule: "budget", why: `Refused: ${stop}.` };

  // 2. The personal deny list, then an autonomy rule that says deny, in both modes.
  const personal = (settings.deny ?? []).findIndex((e) => personalMatch(e, tool, text));
  if (personal >= 0) return { decision: "deny", level: "L4", kind: c.kind, rule: `personal:${personal}`, why: "Refused by your personal deny list." };
  const rules = settings.autonomy ?? [];
  const auto = resolveAutonomy(rules, { agent: req.agent, project: req.project, kind: c.kind });
  if (auto.rule && auto.decision === "deny") return out("deny", c, `autonomy:${rules.indexOf(auto.rule)}`, `Refused: ${auto.why}.`);

  // 3. godmode asks only for spending money and for changes to permissions, hooks or autonomy.
  if (req.mode === "godmode") {
    if (GODMODE_ASKS.includes(c.kind)) return out("ask", c, "mode:godmode", `godmode still asks: ${c.why}.`);
    return out("allow", c, "mode:godmode", `godmode allows: ${c.why}.`);
  }

  // 4. normal, L3: always ask.
  if (c.level === "L3") return out("ask", c, "mode:normal", `Asks: ${c.why} (L3).`);

  // 5. normal, a remembered approval for the same command in the same project.
  const approval = (settings.approvals ?? []).find((a) => a && a.project === req.project && a.tool === tool && a.command === text && text !== "");
  if (approval) return out("allow", c, `approval:${approval.id}`, "Allowed: you chose to always allow this command in this project.");

  // 6. normal, the autonomy rules, then the default table.
  if (auto.rule) return out(auto.decision, c, `autonomy:${rules.indexOf(auto.rule)}`, `${auto.decision === "allow" ? "Allowed" : "Asks"}: ${auto.why}.`);
  if (c.kind === "read" && c.level === "L0") return out("allow", c, "mode:normal", "Allowed: it only reads.");
  if (c.kind === "edit-project-files" && c.level === "L1" && req.trusted === true) {
    // Trust does not cover a file that another program runs or loads later (P4-065). L1 means the path is there.
    if (runsLater(normPath(req.input.file_path ?? req.input.notebook_path, req.cwd, req.home))) return out("ask", c, "mode:normal", "Asks: another program runs or loads this file later, also in a trusted project.");
    return out("allow", c, "mode:normal", "Allowed: an edit in a trusted project.");
  }
  return out("ask", c, "mode:normal", `Asks: ${c.why}${req.trusted !== true && c.kind === "edit-project-files" ? " in a project that is not trusted" : ""}.`);
}
