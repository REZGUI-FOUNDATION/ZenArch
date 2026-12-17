// The tools of the local assistant (P6-131): the read-only tools of the MCP server, `zenarch_help` (a topic file)
// and `zenarch_suggest` (a button for the page). Nothing here writes, runs a command or answers a request:
// the suggestion is only a stream line, and the person's click runs it later, through the usual routes and policy.
import { theSkill, TOPIC_IDS } from "../core/assistant-skill.ts";
import { ToolError } from "../core/assistant-tools.ts";
import type { AssistantTool } from "../core/assistant-tools.ts";
import { ArgError } from "../mcp/protocol.ts";
import { makeTools } from "../mcp/tools.ts";

/** The closed list of actions the model may suggest. The page maps each id to a button. */
export const ACTIONS = ["open-health", "open-settings", "open-tasks", "open-decisions", "open-sessions", "run-check", "repair", "restart", "connect-claude"] as const;
export type ActionId = (typeof ACTIONS)[number];

const spec = (name: string, description: string, parameters: Record<string, unknown>): AssistantTool["spec"] => ({ type: "function", function: { name, description, parameters } });

/** `onAction` is called with the id of the one suggestion of this reply. */
export function assistantTools(home: string, version: string, onAction: (id: ActionId) => void): AssistantTool[] {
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
    spec: spec("zenarch_help", "Explain one part of ZenArch: returns its short guide. Use it before you answer a question about that part.", { type: "object", properties: { topic: { type: "string", enum: [...TOPIC_IDS] } }, required: ["topic"], additionalProperties: false }),
    run(args) {
      const topic = TOPIC_IDS.find((id) => id === args["topic"]);
      if (topic === undefined) throw new ToolError(`topic must be one of: ${TOPIC_IDS.join(", ")}`);
      const text = theSkill()?.topics[topic];
      if (text === undefined || text === "") throw new ToolError("this guide is not available");
      return text;
    },
  };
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
  return [...read, help, suggest];
}
