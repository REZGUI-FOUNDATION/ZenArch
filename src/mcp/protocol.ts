// Pure JSON-RPC 2.0 handler for the read-only MCP server (part 2 of #104). No I/O here.

export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  /** Returns the text of the result. Throw an `ArgError` for bad arguments; any other throw becomes `isError`. */
  run(args: Record<string, unknown>): string;
}

/** A write tool (P3-042): it runs an action through requestAction, which is async. Listed only in channel mode. */
export interface ActionTool extends Omit<Tool, "run"> {
  run(args: Record<string, unknown>): Promise<string>;
}

export interface ToolSet {
  version: string;
  tools: Tool[];
  /** Channel mode (#115): the server declares the claude/channel capability and says how to answer the board. */
  channel?: boolean;
  /** Write tools, channel mode only (P3-042), or the permission tool of a headless run. */
  actions?: ActionTool[];
  /** The server's instructions when neither text below is true of it (the permission server). */
  instructions?: string;
}

const READ_ONLY_TEXT = "ZenArch is read only: these tools only report what your agents are doing and never change anything.";
const CHANNEL_TEXT =
  "Messages from the board arrive as <channel source=\"...zenarch...\" chat_id=\"...\">. The board is in the ZenArch cockpit and cannot see " +
  "this terminal: text you write here never reaches them. Always answer each message by calling the zenarch_reply tool " +
  "(its full name ends with zenarch_reply: mcp__plugin_zenarch_zenarch__zenarch_reply when ZenArch runs as a plugin, mcp__zenarch__zenarch_reply " +
  "when it is registered by hand; if it is deferred, load it with tool search first) with the chat_id from the tag and your full answer. " +
  "Do the work the message asks for, then reply. The other ZenArch tools that write (tasks and locks) go through ZenArch's policy engine: " +
  "an action it does not allow is not run, and the tool says why.";

/** Thrown by a tool when its arguments are invalid (reported as JSON-RPC -32602). */
export class ArgError extends Error {}

export const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST = "2025-11-25";

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;

type Id = string | number | null;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function errorReply(id: Id, code: number, message: string): object {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function ok(id: Id, result: unknown): object {
  return { jsonrpc: "2.0", id, result };
}

function describe(t: Tool | ActionTool): object {
  const { run: _run, ...rest } = t;
  return rest;
}

const failed = (id: Id, e: unknown): object => {
  if (e instanceof ArgError) return errorReply(id, INVALID_PARAMS, e.message);
  const text = e instanceof Error ? e.message : String(e);
  return ok(id, { isError: true, content: [{ type: "text", text: `Tool failed: ${text}` }] });
};

/** The reply to a call of a write tool, or undefined when the message is not one (handleMessage answers it). */
export async function handleAction(msg: unknown, set: ToolSet): Promise<object | undefined> {
  if (!isObject(msg) || msg["method"] !== "tools/call" || !("id" in msg) || !isObject(msg["params"])) return undefined;
  const id = msg["id"];
  const params = msg["params"];
  const tool = set.actions?.find((t) => t.name === params["name"]);
  if (tool === undefined || !(typeof id === "string" || typeof id === "number")) return undefined;
  const args = params["arguments"] ?? {};
  if (!isObject(args)) return errorReply(id, INVALID_PARAMS, "params.arguments must be an object");
  try {
    return ok(id, { content: [{ type: "text", text: await tool.run(args) }] });
  } catch (e) {
    return failed(id, e);
  }
}

function callTool(id: Id, params: unknown, set: ToolSet): object {
  if (!isObject(params) || typeof params["name"] !== "string") return errorReply(id, INVALID_PARAMS, "params.name must be a string");
  const tool = set.tools.find((t) => t.name === params["name"]);
  if (tool === undefined) return errorReply(id, INVALID_PARAMS, `Unknown tool: ${params["name"]}`);
  const args = params["arguments"] ?? {};
  if (!isObject(args)) return errorReply(id, INVALID_PARAMS, "params.arguments must be an object");
  try {
    return ok(id, { content: [{ type: "text", text: tool.run(args) }] });
  } catch (e) {
    return failed(id, e);
  }
}

/** Handle one parsed JSON-RPC message. Returns the reply, or undefined when none is due (notifications). */
export function handleMessage(msg: unknown, tools: ToolSet): object | undefined {
  if (Array.isArray(msg)) return errorReply(null, INVALID_REQUEST, "Batches are not supported");
  if (!isObject(msg) || msg["jsonrpc"] !== "2.0" || typeof msg["method"] !== "string") {
    return errorReply(null, INVALID_REQUEST, "Not a JSON-RPC 2.0 request");
  }
  const method = msg["method"];
  if (!("id" in msg)) return undefined; // notification: never answered
  const id = msg["id"];
  if (!(typeof id === "string" || typeof id === "number")) return errorReply(null, INVALID_REQUEST, "id must be a string or a number");
  const params = msg["params"];
  switch (method) {
    case "initialize": {
      const asked = isObject(params) ? params["protocolVersion"] : undefined;
      const protocolVersion = typeof asked === "string" && SUPPORTED.includes(asked) ? asked : LATEST;
      return ok(id, {
        protocolVersion,
        capabilities: tools.channel === true ? { tools: { listChanged: false }, experimental: { "claude/channel": {} } } : { tools: { listChanged: false } },
        serverInfo: { name: "zenarch", version: tools.version },
        instructions: tools.channel === true ? CHANNEL_TEXT : tools.instructions ?? READ_ONLY_TEXT,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: [...tools.tools, ...(tools.actions ?? [])].map(describe) });
    case "tools/call":
      return callTool(id, params, tools);
    default:
      return errorReply(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
  }
}
