// The tools of the local assistant (P6-131): the read-only tools of the MCP server, `zenarch_help` (a topic file)
// and `zenarch_suggest` (a button for the page). Nothing here writes, runs a command or answers a request:
// the suggestion is only a stream line, and the person's click runs it later, through the usual routes and policy.
import { theSkill, pickTopics } from "../core/assistant-skill.ts";
import { pageNames, passagesText, searchHandbook, theHandbook } from "../core/handbook.ts";
import { ToolError } from "../core/assistant-tools.ts";
import type { AssistantTool } from "../core/assistant-tools.ts";
import { ArgError } from "../mcp/protocol.ts";
import { makeTools } from "../mcp/tools.ts";
import { healthText, settingsText } from "./assistant-place-tools.ts";
import type { PartsNow } from "./assistant-place-tools.ts";

/** The closed list of actions the model may suggest. The page maps each id to a button. */
export const ACTIONS = ["open-health", "open-settings", "open-tasks", "open-decisions", "open-sessions", "run-check", "repair", "restart", "connect-claude"] as const;
export type ActionId = (typeof ACTIONS)[number];

const spec = (name: string, description: string, parameters: Record<string, unknown>): AssistantTool["spec"] => ({ type: "function", function: { name, description, parameters } });

/** `onAction` is called with the id of the one suggestion of this reply. */
export function assistantTools(home: string, version: string, onAction: (id: ActionId) => void, parts?: PartsNow): AssistantTool[] {
  const read = makeTools(home, version).tools
    .filter((t) => t.annotations.readOnlyHint)
    .map((t): AssistantTool => ({
      spec: spec(t.name, t.description, t.inputSchema),
      run(args) {
        try {
          return t.run(args);
        } catch (e) {
          throw e instanceof ArgError ? new ToolError(e.message) : e;
        }
      },
    }));
  let suggested: ActionId | undefined;
  const help: AssistantTool = {
    spec: spec("zenarch_help", "Look in the ZenArch handbook. Give a topic or the person's question in their own words; returns the best 1 to 3 passages with their page. Call it first whenever you are not sure how something in ZenArch works. Never guess and never search the web for ZenArch.", { type: "object", properties: { topic: { type: "string", description: "A topic (for example connect, repair, phone) or a free question" } }, required: ["topic"], additionalProperties: false }),
    run(args) {
      const q = args["topic"];
      if (typeof q !== "string" || q.trim() === "" || q.length > 300) throw new ToolError("topic must be a short text: a topic or a question");
      const found = searchHandbook(q);
      if (found.length > 0) return passagesText(found);
      // No handbook page matched: the older topic files, then the list of pages, so the model can say where to look.
      const old = pickTopics(q).map((id) => theSkill()?.topics[id] ?? "").filter((t) => t !== "");
      if (old.length > 0) return old.join("\n\n");
      throw new ToolError(`nothing in the handbook matches. Say you do not know. Pages: ${pageNames(theHandbook()).join(", ")}`);
    },
  };
  const health: AssistantTool = { spec: spec("zenarch_health", "The state of each part of ZenArch now (works, weak, broken), and any repair that waits. Read only.", { type: "object", properties: {}, additionalProperties: false }), run: () => healthText(parts) };
  const settings: AssistantTool = { spec: spec("zenarch_settings", "The assistant's own settings: gateway, model (or automatic), language place, guardian, godmode, updates. Never a key. Read only.", { type: "object", properties: {}, additionalProperties: false }), run: () => settingsText(home) };
  const suggest: AssistantTool = {
    spec: spec("zenarch_suggest", "Offer the person ONE button. Nothing runs until they press it. Call it at most once per reply, then say in one short sentence what the button does.", { type: "object", properties: { action: { type: "string", enum: [...ACTIONS] } }, required: ["action"], additionalProperties: false }),
    run(args) {
      const action = ACTIONS.find((id) => id === args["action"]);
      if (action === undefined) throw new ToolError(`action must be one of: ${ACTIONS.join(", ")}`);
      if (suggested !== undefined) throw new ToolError("one button was already offered in this reply");
      suggested = action;
      onAction(action);
      return "The button is shown to the person. Nothing has run. Do not say it was done.";
    },
  };
  return [...read, help, health, settings, suggest];
}
