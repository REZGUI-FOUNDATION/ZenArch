// Start an ACP agent from the human's list and hold its session (task P5-029, board 15/12/2026, Q11;
// design docs/design/P5-002-acp-adapter.md). Protocol facts read 15/12/2026 on GitHub,
// agentclientprotocol/agent-client-protocol, docs/protocol/v1/initialization.mdx, session-setup.mdx and
// prompt-turn.mdx: initialize { protocolVersion: 1, clientCapabilities }, session/new { cwd, mcpServers }
// answers { sessionId }, session/prompt { sessionId, prompt: ContentBlock[] } answers { stopReason }.
// ZenArch offers no file system and no terminal, so the agent uses its own tools. Only listed entries
// start, without a shell; every launch is audited with its command and folder. Permission requests
// become decision cards (permission.ts): no answer means reject. Journal records feed fold.ts.
import { type ChildProcess, spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";

import { AuditLog } from "../../core/audit.ts";
import { Journal } from "../../core/journal.ts";
import { refusedEntry, readAcpAgents } from "./agents.ts";
import { ACP } from "./fold.ts";
import { askHuman } from "./permission.ts";
import { AcpLink } from "./rpc.ts";
import { AcpBoard } from "./snapshot.ts";

export interface AcpSession {
  /** ZenArch's id for this run (the journal key). */
  session: string;
  /** The agent's own session id. */
  agentSession: string;
  prompt(text: string): Promise<string | undefined>;
  stop(): void;
}

export interface LaunchOptions {
  spawn?: typeof nodeSpawn;
  /** Wait for a human answer to a permission request (permission.ts default). */
  waitMs?: number;
  /** Shared by every launch of this process, so the register sees all ACP sessions (P5-030). */
  board?: AcpBoard;
}

/** The child's environment: the user's, without ZenArch's own variables. */
export function agentEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !k.toUpperCase().startsWith("ZENARCH_")));
}

/** Start the listed agent `name` in `folder` and open one ACP session. */
export async function launchAcp(home: string, name: string, folder: string, o: LaunchOptions = {}): Promise<AcpSession> {
  const entry = readAcpAgents(home).find((a) => a.name === name);
  if (entry === undefined) throw new Error(`"${name}" is not on the ACP agent list`);
  const why = refusedEntry(entry);
  if (why !== undefined) throw new Error(why);
  const session = randomUUID();
  const journal = new Journal(home);
  const board = o.board;
  const log = (type: string, data: Record<string, unknown>): void => {
    const record = journal.append(type, { session, ...data }, { source: "acp" });
    board?.note(record);
  };
  new AuditLog(home).append({ actor: "human", action: "acp.launch", target: session, detail: { agent: name, command: entry.command, args: entry.args, folder } });
  const child: ChildProcess = (o.spawn ?? nodeSpawn)(entry.command, entry.args, { cwd: folder, env: agentEnv(), shell: false, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  child.on("exit", (code) => log(ACP.exit, { code }));
  child.on("error", (e) => log(ACP.error, { message: e.message.slice(0, 200) }));
  const link = new AcpLink(child.stdout!, child.stdin!, {
    update: (p) => {
      const u = (p as { update?: { sessionUpdate?: unknown; status?: unknown } } | null)?.update;
      log(ACP.update, { kind: typeof u?.sessionUpdate === "string" ? u.sessionUpdate.slice(0, 60) : "unknown", ...(typeof u?.status === "string" ? { toolStatus: u.status.slice(0, 30) } : {}) });
    },
    permission: async (p) => {
      const request = randomUUID();
      log(ACP.permission, { request });
      const result = await askHuman(home, p, o.waitMs !== undefined ? { waitMs: o.waitMs, pollMs: 20 } : {});
      log(ACP.answered, { request, outcome: result.outcome.outcome });
      return result;
    },
    problem: (why) => log(ACP.error, { message: why }),
  });
  try {
    await link.request("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "zenarch", title: "ZenArch" } });
    const created = (await link.request("session/new", { cwd: folder, mcpServers: [] })) as { sessionId?: unknown } | null;
    if (typeof created?.sessionId !== "string") throw new Error("the agent gave no session id");
    const agentSession = created.sessionId;
    log(ACP.start, { agent: name, folder });
    return {
      session,
      agentSession,
      async prompt(text) {
        log(ACP.prompt, {});
        const r = (await link.request("session/prompt", { sessionId: agentSession, prompt: [{ type: "text", text }] })) as { stopReason?: unknown } | null;
        const stopReason = typeof r?.stopReason === "string" ? r.stopReason.slice(0, 60) : undefined;
        log(ACP.stop, stopReason !== undefined ? { stopReason } : {});
        return stopReason;
      },
      stop: () => void child.kill(),
    };
  } catch (e) {
    child.kill();
    log(ACP.error, { message: (e as Error).message.slice(0, 200) });
    throw e;
  }
}
