// The read-only tools of the MCP server (part 2 of #104, P2-071). Each reads the data home on every call.
import { listPending } from "../core/decisions.ts";
import { helpAnswer } from "../core/handbook.ts";
import { ProblemLog } from "../core/problem-log.ts";
import { sitrepMarkdown } from "../core/sitrep.ts";
import { activityView } from "../server/activity-route.ts";
import { registerView } from "../server/agents-route.ts";
import { currentSitrep } from "../server/source.ts";
import { actionTools } from "./actions.ts";
import { healthFromFiles } from "./health.ts";
import { replyTool } from "./channel.ts";
import { ArgError, type Tool, type ToolSet } from "./protocol.ts";
import { auditHeld, gateText } from "../core/send-gate.ts";
import { DESTINATIONS } from "../core/sensitivity.ts";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function schema(properties: Record<string, unknown>): Record<string, unknown> {
  return { type: "object", properties, additionalProperties: false };
}

/** Reject any argument that is not in `allowed`. */
function only(args: Record<string, unknown>, allowed: string[]): void {
  for (const key of Object.keys(args)) if (!allowed.includes(key)) throw new ArgError(`Unknown argument: ${key}`);
}

/** With `chatSession` (channel mode) the zenarch_reply tool and the write tools (P3-042) are added and the channel capability declared. */
export function makeTools(home: string, version: string, chatSession?: string): ToolSet {
  const tools: Tool[] = [
    {
      name: "zenarch_situation_report",
      title: "Situation report",
      description: "The ZenArch situation report: sessions, what needs a human, agent companies and quota. Read only.",
      inputSchema: schema({ format: { type: "string", enum: ["markdown", "json"], default: "markdown" } }),
      annotations: READ_ONLY,
      run(args) {
        only(args, ["format"]);
        const format = args["format"] ?? "markdown";
        if (format !== "markdown" && format !== "json") throw new ArgError('format must be "markdown" or "json"');
        const sitrep = currentSitrep(home);
        return format === "json" ? JSON.stringify(sitrep, null, 2) : sitrepMarkdown(sitrep);
      },
    },
    {
      name: "zenarch_needs_you",
      title: "What needs a human",
      description: "Sessions that wait for a human decision and agent companies with pending approvals. Read only.",
      inputSchema: schema({}),
      annotations: READ_ONLY,
      run(args) {
        only(args, []);
        const sitrep = currentSitrep(home);
        const companies = sitrep.agents
          .filter((c) => c.pendingApprovals > 0)
          .map((c) => ({ company: c.company, companyName: c.companyName, pendingApprovals: c.pendingApprovals }));
        return JSON.stringify({ sessions: sitrep.needsYou, companies }, null, 2);
      },
    },
    {
      name: "zenarch_pending_decisions",
      title: "Pending permission requests",
      description: "Permission requests that wait for a human answer in ZenArch, oldest first, with their age in seconds. The tool input was redacted by the hook. Read only: it never answers.",
      inputSchema: schema({}),
      annotations: READ_ONLY,
      run(args) {
        only(args, []);
        const now = Date.now();
        // No full folder path in MCP output (as for the situation report): the project is the folder's last part.
        const pending = listPending(home, new Date(now)).map((d) => ({
          id: d.id, tool: d.tool_name, input: d.tool_input, session: d.session_id, project: d.cwd?.split(/[\\/]/).filter(Boolean).pop(),
          ageSeconds: Math.max(0, Math.round((now - Date.parse(d.ts)) / 1000)), expires: d.expires,
        }));
        return JSON.stringify({ pending }, null, 2);
      },
    },
    {
      name: "zenarch_recent_activity",
      title: "Recent activity",
      description: "The most recent activity items, newest first. Read only.",
      inputSchema: schema({ limit: { type: "integer", minimum: 1, maximum: 100, default: 30 } }),
      annotations: READ_ONLY,
      run(args) {
        only(args, ["limit"]);
        const limit = args["limit"] ?? 30;
        if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new ArgError("limit must be an integer from 1 to 100");
        return JSON.stringify(activityView(home, limit), null, 2);
      },
    },
    {
      name: "zenarch_agents",
      title: "Agent register",
      description: "Every agent ZenArch can see (interactive sessions and agent-company agents), with its heartbeat (live, quiet, unknown, probably-closed or gone: unknown when no end signal came and it went quiet, probably-closed after 3 hours with no signal and no end signal, gone only after an end signal; from its last signal) and the number of ready tasks in its queue. Read only.",
      inputSchema: schema({}),
      annotations: READ_ONLY,
      run(args) {
        only(args, []);
        return JSON.stringify(registerView(home), null, 2);
      },
    },
    {
      name: "zenarch_open_problems",
      title: "What is wrong",
      description: "The problems ZenArch has open now, newest first: code, level, one plain sentence, what ZenArch does about it, how many times and when. Codes and counts only: no message, path or key. Read only.",
      inputSchema: schema({}),
      annotations: READ_ONLY,
      run(args) {
        only(args, []);
        const open = new ProblemLog(home).list().map((p) => ({ code: p.code, ...(p.part === undefined ? {} : { part: p.part }), level: p.level, sentence: p.sentence.en, doing: p.doing.en, count: p.count, first: p.first, last: p.last }));
        return JSON.stringify({ open }, null, 2);
      },
    },
    {
      name: "zenarch_help",
      title: "ZenArch handbook",
      description: "Look in the ZenArch handbook. Give a topic (connect, repair, phone) or a question in your own words; returns the best 1 to 3 passages with their page. Call it first whenever you are not sure how something in ZenArch works. Read only: it reads the handbook files of the package and nothing else.",
      inputSchema: schema({ topic: { type: "string", minLength: 1, maxLength: 300, description: "A topic or a free question" } }),
      annotations: READ_ONLY,
      run(args) {
        only(args, ["topic"]);
        const q = args["topic"];
        if (typeof q !== "string" || q.trim() === "" || q.length > 300) throw new ArgError("topic must be a short text: a topic or a question");
        const a = helpAnswer(q);
        return a.found ? a.text : `Nothing in the handbook matches. Say you do not know. Pages: ${a.pages.join(", ")}`;
      },
    },
    {
      name: "zenarch_health",
      title: "Health of ZenArch",
      description: "The health of ZenArch as far as the data home shows it: the problems open now (code, part, level, sentence), the stop switch and whether a server was recorded. It does not run the checks: the live state of each part is in the running server, so for that point the person to the Health page or `zenarch repair`. Read only.",
      inputSchema: schema({}),
      annotations: READ_ONLY,
      run(args) {
        only(args, []);
        return healthFromFiles(home);
      },
    },
  ];
  // P4-032: every tool result passes the send gate on its way to the agent session; a held one is audited.
  const dest = DESTINATIONS["mcp-tools"]!;
  for (const tool of tools) {
    const run = tool.run;
    tool.run = (args) => {
      const out = gateText(run(args), "status", dest);
      if (out.held) auditHeld(home, dest, out.held, { tool: tool.name });
      return out.text;
    };
  }
  if (chatSession === undefined) return { version, tools };
  return { version, tools: [...tools, replyTool(home, chatSession)], channel: true, actions: actionTools(home, chatSession) };
}
