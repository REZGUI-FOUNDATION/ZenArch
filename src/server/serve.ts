// Wire the read-only picture together (part 1.8, #61): the adapters write to the journal,
// the server reads it. Used by `npm run serve`.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClaudeCodePlugin } from "../adapters/claude-code/plugin.ts";
import { createOpenClawPlugin } from "../adapters/openclaw/plugin.ts";
import { createPaperclipPlugin } from "../adapters/paperclip/plugin.ts";
import { AuditLog } from "../core/audit.ts";
import { startDecisionCleaner } from "../core/decisions-clean.ts";
import { newKey } from "../sensors/answer-mac.mjs";
import { startPolicyInbox } from "../core/policy-audit.ts";
import { ensureWatchStart } from "../core/policy-watch.ts";
import { EventBus } from "../core/events.ts";
import { PairingBook } from "../core/pairing.ts";
import { startRecurring } from "../core/recurring.ts";
import { startSecretsAudit } from "../core/secrets-audit.ts";
import { Registry } from "../core/registry.ts";
import { startServer } from "./http.ts";
import type { Activity, RunningServer } from "./http.ts";
import { activityRoute } from "./activity-route.ts";
import { assistantRoute } from "./assistant-route.ts";
import { auditRoute } from "./audit-route.ts";
import { tasksRoute } from "./tasks-route.ts";
import { handoffRoute } from "./handoff-route.ts";
import { agentsRoute } from "./agents-route.ts";
import { locksRoute } from "./locks-route.ts";
import { attentionRoute } from "./attention-route.ts";
import { chatRoute } from "./chat-route.ts";
import { folderRoute } from "./folder-route.ts";
import { launchRoute } from "./launch-route.ts";
import { leadRoute } from "./lead-route.ts";
import { reportRoute } from "./report-route.ts";
import { reviewRoute } from "./review-route.ts";
import { catalogRoute } from "./catalog-route.ts";
import { decisionsRoute } from "./decisions-route.ts";
import { approvalsRoute } from "./approvals-route.ts";
import { denyRoute } from "./deny-route.ts";
import { createStream } from "./sse.ts";
import { staticRoute } from "./static.ts";
import { uploadRoute } from "./upload-route.ts";
import { createUpdateChecker } from "./update-checker.ts";
import { updateDisabledRoute, updateRoute } from "./update-route.ts";
import { autonomyRoute } from "./autonomy-route.ts";
import { policyRoute } from "./policy-route.ts";
import { haltRoute } from "./halt-route.ts";
import { connectRoute } from "./connect-route.ts";
import { addressProblem, localAddresses, readPhoneSettings } from "../core/phone.ts";
import { type PhoneListener, phoneSitrepRoute, startPhoneListener } from "./phone-listener.ts";
import { connectionsRoute } from "./connections-route.ts";
import { recipesRoute } from "./recipes-route.ts";
import { forgetRoute } from "./forget-route.ts";

/** Env var that hands the start token to the restarted server, so the open browser tab keeps working. */
export const TOKEN_ENV = "ZENARCH_RESTART_TOKEN";

/** The UI build folder (part 1.9 fills it); missing is fine. */
export const UI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../ui/dist");

export interface ServeOptions {
  home: string;
  port?: number;
  /** Read agent companies from the local orchestrator (default true). */
  paperclip?: boolean;
  /** Read a loopback OpenClaw gateway at this ws:// address (off when absent; docs/openclaw.md). */
  openclaw?: string;
  /** Claude Code projects folder (default: the real one). */
  projectsDir?: string;
  uiDir?: string;
  /** Start token to reuse (set by a self-restart). */
  token?: string;
  /** The running version; turns on the update routes and the update checker (#111). */
  currentVersion?: string;
}

export interface Serving {
  server: RunningServer;
  /** The phone listener (P6-003), only while phone access is on and its address is on this PC. */
  phone?: PhoneListener;
  stop(): Promise<void>;
}

export async function serve(options: ServeOptions): Promise<Serving> {
  const registry = new Registry(new EventBus());
  const claude = options.projectsDir === undefined ? { home: options.home } : { home: options.home, projectsDir: options.projectsDir };
  registry.register(createClaudeCodePlugin(claude));
  await registry.enable("claude-code");
  if (options.paperclip !== false) {
    registry.register(createPaperclipPlugin({ home: options.home }));
    await registry.enable("paperclip");
  }
  if (options.openclaw !== undefined) {
    registry.register(createOpenClawPlugin({ home: options.home, url: options.openclaw }));
    await registry.enable("openclaw");
  }
  const stream = createStream(options.home);
  const cleaner = startDecisionCleaner(options.home);
  newKey(options.home); // a fresh answer key at each start (P2-119): answers signed before no longer count
  // Policy decisions the hooks wrote to their inbox go to the audit log every two seconds (P2-037).
  const policyInbox = startPolicyInbox(options.home);
  // The policy starts watching for three days, from the first start with no policy document (P2-115).
  try {
    ensureWatchStart(options.home);
  } catch {
    // the hook reads a missing document as watching; the next start tries again
  }
  // Recurring tasks (P3-015): due tasks are created once a minute while the server runs, each audited.
  const schedulerAudit = new AuditLog(options.home);
  const recurring = startRecurring(options.home, (e) => schedulerAudit.append({ actor: "zenarch", ...e }));
  // Files an agent wrote with a secret in them (P4-060): one audit entry per journal line, once a minute.
  const secrets = startSecretsAudit(options.home, (e) => schedulerAudit.append({ actor: "zenarch", ...e }));
  const port = options.port;
  const activity: Activity = { inFlight: 0, lastEnd: 0 };
  const pairing = new PairingBook(options.home);
  const routes = [stream.route, chatRoute(options.home), folderRoute(options.home), launchRoute(options.home), leadRoute(options.home), uploadRoute(options.home), assistantRoute(options.home), auditRoute(options.home), activityRoute(options.home), reportRoute(options.home), reviewRoute(options.home), decisionsRoute(options.home), autonomyRoute(options.home), denyRoute(options.home), approvalsRoute(options.home), policyRoute(options.home), haltRoute(options.home), forgetRoute(options.home), connectionsRoute(options.home, undefined, pairing), tasksRoute(options.home), handoffRoute(options.home), agentsRoute(options.home), locksRoute(options.home), attentionRoute(options.home), catalogRoute(), recipesRoute(options.home)];
  let restart = (): void => undefined;
  const current = options.currentVersion;
  const checker = current === undefined ? undefined : createUpdateChecker({ home: options.home, current, activity, restart: () => restart() });
  if (checker !== undefined && current !== undefined) routes.push(updateRoute({ home: options.home, current, checker, restart: () => restart() }));
  else routes.push(updateDisabledRoute());
  const server = await startServer({
    home: options.home,
    ...(port === undefined ? {} : { port }),
    ...(options.token === undefined ? {} : { token: options.token }),
    activity,
    connect: connectRoute(options.home, undefined, pairing),
    routes: [...routes, staticRoute(options.uiDir ?? UI_DIR)],
  });
  const phone = await startPhone(options.home, options.uiDir ?? UI_DIR, (e) => schedulerAudit.append({ actor: "zenarch", ...e }));
  // After an install: stop this server (frees the port), start a detached one with the same
  // port and token, then exit. If the new one cannot start, nothing else is left running.
  restart = () => {
    void (async () => {
      await serving.stop();
      const entry = process.argv[1];
      if (entry !== undefined) {
        spawn(process.execPath, [entry, "serve", "--port", String(server.port), "--no-open"], { detached: true, stdio: "ignore", env: { ...process.env, [TOKEN_ENV]: server.token } }).unref();
      }
      process.exit(0);
    })();
  };
  checker?.start();
  const serving: Serving = {
    server,
    ...(phone === undefined ? {} : { phone }),
    async stop() {
      await phone?.close();
      checker?.stop();
      cleaner.stop();
      policyInbox.stop();
      recurring.stop();
      secrets.stop();
      stream.close();
      await server.close();
      for (const name of ["openclaw", "paperclip", "claude-code"]) if (registry.state(name) === "enabled") await registry.disable(name);
    },
  };
  return serving;
}

/** The phone listener (P6-003, board Q1: A): off by default; on only with a private address on this PC.
 *  A failed start is audited and leaves the 127.0.0.1 listener running alone. */
async function startPhone(home: string, uiDir: string, audit: (e: { action: string; detail: Record<string, unknown> }) => void): Promise<PhoneListener | undefined> {
  const settings = readPhoneSettings(home);
  if (!settings.on || settings.address === undefined) return undefined;
  const problem = addressProblem(settings.address, localAddresses());
  if (problem !== undefined) {
    audit({ action: "phone.listen-failed", detail: { reason: problem } });
    return undefined;
  }
  try {
    const listener = await startPhoneListener({ home, address: settings.address, port: settings.port, routes: [phoneSitrepRoute(home), staticRoute(uiDir)] });
    audit({ action: "phone.listen", detail: { address: settings.address, port: listener.port } });
    return listener;
  } catch (e) {
    audit({ action: "phone.listen-failed", detail: { reason: (e as Error).message } });
    return undefined;
  }
}
