// The tool loop of the local assistant (P6-131): the model may call tools, ZenArch runs them and sends the results
// back, at most four rounds, then one last request without tools. Text keeps streaming to the page in every round.
// Own code over the OpenAI chat format; the HTTP part is in local-model-client.ts (chatRound).
// Every result passes the send gate for the destination `local-model` and is capped. A tool the model invents, or
// arguments it gets wrong, are answered with a short error as the tool result: nothing here throws for them.
import { chatRound, GatewayError, MAX_REPLY } from "./local-model-client.ts";
import type { ChatCompletionOptions, ToolCall, ToolSpec, WireTurn } from "./local-model-client.ts";
import { auditHeld, gateText } from "./send-gate.ts";
import { DESTINATIONS } from "./sensitivity.ts";

export const MAX_ROUNDS = 4;
export const MAX_RESULT = 6000;
/** A failure with these statuses on the first request that carries tools means the gateway or model has no tool support. */
const NO_TOOLS_STATUS = new Set([400, 404, 422, 501]);

/** A failure whose message is safe to hand to the model as the tool result. */
export class ToolError extends Error {}

export interface AssistantTool {
  spec: ToolSpec;
  run(args: Record<string, unknown>): string | Promise<string>;
}

export interface ToolLoopOptions extends Omit<ChatCompletionOptions, "tools" | "messages"> {
  messages: WireTurn[];
  tools: AssistantTool[];
  /** For the audit entry of a held result. */
  home: string;
  /** Called with the name of each tool that runs, before it runs: audit by name only, never content. */
  onRun?: (name: string) => void;
}

// Gateway and model pairs that refused tools, for this process only (memory, never saved).
const noTools = new Set<string>();
export const forgetNoTools = (): void => noTools.clear();

/** The text of a tool result within MAX_RESULT: valid JSON stays valid (long lists are shortened), other text is cut. Pure. */
export function capResult(text: string, max: number = MAX_RESULT): string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return text.length <= max ? text : `${text.slice(0, max - 6)}\n[cut]`;
  }
  const compact = JSON.stringify(value);
  if (compact.length <= max) return compact;
  // Keep the first half of the longest list until it fits, and say so in the wrapper.
  const wrapper = (v: unknown): string => JSON.stringify({ cut: "lists were shortened", data: v });
  let current = value;
  for (let i = 0; i < 40; i++) {
    const next = halveLongest(current);
    if (next === undefined) break;
    current = next.value;
    if (wrapper(current).length <= max) return wrapper(current);
  }
  return JSON.stringify({ cut: "too long to show" });
}

/** A copy with the longest array (anywhere inside) cut to its first half, or undefined when no array has two items. */
function halveLongest(value: unknown): { value: unknown } | undefined {
  let best: unknown[] | undefined;
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      if (v.length >= 2 && (best === undefined || JSON.stringify(v).length > JSON.stringify(best).length)) best = v;
      v.forEach(walk);
    } else if (typeof v === "object" && v !== null) Object.values(v).forEach(walk);
  };
  walk(value);
  if (best === undefined) return undefined;
  const target = best;
  const copy = (v: unknown): unknown => {
    if (v === target) return target.slice(0, Math.ceil(target.length / 2)).map(copy);
    if (Array.isArray(v)) return v.map(copy);
    if (typeof v === "object" && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
    return v;
  };
  return { value: copy(value) };
}

const safeName = (name: string): string => name.replace(/[^\w.-]/g, "?").slice(0, 40);

/** Run one call: the text to send back as its result. Never throws except for a Stop. */
async function runCall(call: ToolCall, byName: Map<string, AssistantTool>, o: ToolLoopOptions): Promise<string> {
  const tool = byName.get(call.function.name);
  if (tool === undefined) return `Error: there is no tool called "${safeName(call.function.name)}". Use only: ${[...byName.keys()].join(", ")}.`;
  let args: unknown;
  try {
    args = call.function.arguments.trim() === "" ? {} : JSON.parse(call.function.arguments);
  } catch {
    return "Error: the arguments are not valid JSON.";
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) return "Error: the arguments must be a JSON object.";
  o.onRun?.(tool.spec.function.name);
  let out: string;
  try {
    out = await tool.run(args as Record<string, unknown>);
  } catch (e) {
    return e instanceof ToolError ? `Error: ${e.message}` : "Error: the tool failed.";
  }
  const dest = DESTINATIONS["local-model"]!;
  const gated = gateText(out, "status", dest);
  if (gated.held) auditHeld(o.home, dest, gated.held, { tool: tool.spec.function.name });
  return capResult(gated.text);
}

/** The reply of the model, with tool rounds. Returns all the text streamed, rounds joined by a blank line. */
export async function chatWithTools(o: ToolLoopOptions): Promise<string> {
  const memory = `${o.endpoint}\n${o.model}`;
  const byName = new Map(o.tools.map((t) => [t.spec.function.name, t]));
  const specs = o.tools.map((t) => t.spec);
  const messages = [...o.messages];
  let withTools = specs.length > 0 && !noTools.has(memory);
  let total = "";
  const { tools: _t, messages: _m, home: _h, onRun: _r, ...base } = o;
  for (let round = 1; ; round++) {
    let final = !withTools || round > MAX_ROUNDS;
    // A later round's text starts on a new line, and the whole reply stays within the cap.
    let began = false;
    const onDelta = (piece: string): void => {
      let out = piece;
      if (!began && total !== "") out = `\n\n${piece}`;
      out = out.slice(0, MAX_REPLY - total.length);
      if (out === "") return;
      began = true;
      total += out;
      o.onDelta(out);
    };
    const send = (withSpecs: boolean) => chatRound({ ...base, messages, onDelta, ...(withSpecs ? { tools: specs } : {}) });
    let r;
    try {
      r = await send(!final);
    } catch (e) {
      if (!(round === 1 && withTools && e instanceof GatewayError && e.status !== undefined && NO_TOOLS_STATUS.has(e.status))) throw e;
      r = await send(false); // once, without tools; remembered only when this works
      noTools.add(memory);
      withTools = false;
      final = true;
    }
    if (final || r.calls.length === 0) {
      if (total.trim() === "") throw new GatewayError("empty", "the gateway sent an empty reply");
      return total;
    }
    messages.push({ role: "assistant", content: r.text === "" ? null : r.text, tool_calls: r.calls });
    for (const call of r.calls) {
      if (o.signal?.aborted === true) throw new GatewayError("stopped", "stopped");
      messages.push({ role: "tool", tool_call_id: call.id, content: await runCall(call, byName, o) });
    }
    if (o.signal?.aborted === true) throw new GatewayError("stopped", "stopped");
  }
}
