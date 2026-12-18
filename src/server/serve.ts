// Wire the read-only picture together (part 1.8, #61): the adapters write to the journal,
// the server reads it. Used by `npm run serve`.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClaudeCodePlugin } from "../adapters/claude-code/plugin.ts";
import { createOpenClawPlugin } from "../adapters/openclaw/plugin.ts";
import { createAgentsRepoPlugin } from "../adapters/agents-repo/plugin.ts";
import { DEFAULT_BASE_URL } from "../adapters/paperclip/client.ts";
import { createPaperclipPlugin } from "../adapters/paperclip/plugin.ts";
import { createTelegramPlugin } from "../adapters/telegram/plugin.ts";
import { handleChannelMessage } from "../core/channel-forward.ts";
import { listenChannels } from "../core/channel.ts";
import { RepoAlerts } from "../core/repo-alerts.ts";
import { AuditLog } from "../core/audit.ts";
import { startDecisionCleaner } from "../core/decisions-clean.ts";
import { newKey } from "../sensors/answer-mac.mjs";
import { startPolicyInbox } from "../core/policy-audit.ts";
import { ensureWatchStart } from "../core/policy-watch.ts";
import { EventBus } from "../core/events.ts";
import { PairingBook } from "../core/pairing.ts";
import { startRecurring } from "../core/recurring.ts";
import { startBudgetStops } from "../core/budget-stop.ts";
import { quotaCell } from "../core/sitrep.ts";
import { startChatProbe } from "./chat-probe.ts";
import { startSecretsAudit } from "../core/secrets-audit.ts";
import { readRateLimits, recordsSince } from "./source.ts";
import { keepCopies } from "../core/control-copies.ts";
import { HealthNotices } from "../core/health-notices.ts";
import { ProblemLog, problemLog, useProblemLog } from "../core/problem-log.ts";
import { Registry } from "../core/registry.ts";
import { Health } from "../core/repair/check.ts";
import { checkContext } from "../core/repair/checks.ts";
import { RepairEngine } from "../core/repair/engine.ts";
import { LiveParts } from "../core/repair/live.ts";
import { startServer } from "./http.ts";
import type { Activity, Route, RunningServer } from "./http.ts";
import { activityRoute } from "./activity-route.ts";
import { assistantRoute } from "./assistant-route.ts";
import { claudeChatRoute } from "./claude-chat-route.ts";
import { claudeChatRoute } from "./claude-chat-route.ts";
import { gatewayAskRoute } from "./gateway-ask-route.ts";
import { gatewayStartRoute } from "./gateway-start-route.ts";
import { GatewayWatch } from "./gateway-watch.ts";
import { auditRoute } from "./audit-route.ts";
import { tasksRoute } from "./tasks-route.ts";
import { timelineRoute } from "./timeline-route.ts";
import { handoffRoute } from "./handoff-route.ts";
import { agentsRoute, registerView } from "./agents-route.ts";
import { locksRoute } from "./locks-route.ts";
import { agentsRepoRoute } from "./agents-repo-route.ts";
import { attentionRoute } from "./attention-route.ts";
import { chatRoute } from "./chat-route.ts";
import { folderRoute } from "./folder-route.ts";
import { launchRoute } from "./launch-route.ts";
import { leadRoute } from "./lead-route.ts";
import { reportRoute } from "./report-route.ts";
import { reviewRoute } from "./review-route.ts";
import { adaptersRoute } from "./adapters-route.ts";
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
import { trustedRoute } from "./trusted-route.ts";
import { policyRoute } from "./policy-route.ts";
import { guardianRoute, type Watched } from "./guardian-route.ts";
import { repairRoute } from "./repair-route.ts";
import { restartRoute } from "./restart-route.ts";
import { problemsRoute, problemsView } from "./problems-route.ts";
import { healthRoute, healthView } from "./health-route.ts";
import { SharedRepairs } from "../core/repair/shared-load.ts";
import { shareRoute } from "./share-route.ts";
import { AutoShare, closeCutSendings, ghProgram } from "../core/repair/share-gh.ts";
import type { Gh } from "../core/repair/share-gh.ts";
import { learnedRemedies } from "../core/repair/learned.ts";
import { UnknownFaults } from "../core/repair/unknown.ts";
import { unknownRoute } from "./unknown-route.ts";
import { IncidentHistory } from "../core/repair/history.ts";
import { pushRoute } from "./push-route.ts";
import { startPushWatch } from "./push-watch.ts";
import { budgetsRoute } from "./budgets-route.ts";
import { buildConnectPlan, connectClaudeRoute, connectFile } from "./connect-claude.ts";
import { connectUndoRoute } from "./connect-claude-undo.ts";
import { liveTokenReader } from "./server-file.ts";
import { haltRoute } from "./halt-route.ts";
import { connectRoute } from "./connect-route.ts";
import { PairingCodes } from "../core/phones.ts";
import type { PhoneListener } from "./phone-listener.ts";
import { PhoneControl, phoneRoute } from "./phone-route.ts";
import { inboxRoute } from "./inbox-route.ts";
import { botsRoute } from "./bots-route.ts";
import { captureSortRoute } from "./capture-sort-route.ts";
import { capturesRoute } from "./captures-route.ts";
import { connectionsRoute } from "./connections-route.ts";
import { readTools } from "../core/tool-store.ts";
import { metricsRoute } from "./metrics-route.ts";
import { toolsRoute } from "./tools-route.ts";
import { recipesRoute } from "./recipes-route.ts";
import { planRoute } from "./plan-route.ts";
import { startPlanRunner } from "./plan-runner.ts";
import type { PlanRunner } from "./plan-runner.ts";
import { bestFor } from "../core/reliability.ts";
import { realPorts } from "../core/operation-ports.ts";
import { plansView } from "../core/plan-service.ts";
import { HANDLERS } from "../core/request-action.ts";
import { defaultHandoffDeps } from "./handoff-route.ts";
import { handoffHandlerWithLaunch } from "./handoff-launch.ts";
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
  /** False: no adapter and no channel, the "start without plugins" of the safe page (P6-094). Default true. */
  plugins?: boolean;
  /** Another `gh` for the agents-repo plugin; tests only (P5-058). */
  agentsRepoGh?: Gh;
  /** The guardian that watches this server (P6-093); after an update it makes the new start, not this process. */
  guardian?: Watched & { renew(port: number): Promise<void>; onRecorded?(fn: () => void): void };
}

export interface Serving {
  server: RunningServer;
  /** The phone listener (P6-003), only while phone access is on and its address is on this PC. */
  readonly phone: PhoneListener | undefined;
  /** The state of each part of ZenArch (P6-095): `current()` reads it, `run()` checks again. */
  readonly health: Health;
  /** The repair engine (P6-096): `state()` reads, `answer()` and `retry()` are for the human, `signal()` for a failure. */
  readonly repairs: RepairEngine;
  /** The register of open problems (P6-140): `report`, `clear`, `list`. */
  readonly problems: ProblemLog;
  /** `wanted`: the human stopped ZenArch, so the open pages are told (P6-111). Not for an update, which starts it again. */
  stop(wanted?: boolean): Promise<void>;
}

/** The shared 5-hour limit in percent, when the status line reports it (for the stop budgets, P4-041). */
function fiveHour(home: string): number | undefined {
  const cell = quotaCell(readRateLimits(home));
  return cell.recorded ? cell.fiveHourPct : undefined;
}

/** The routes a signed-in phone may reach: a short list, never the settings or the connect routes (P1-103 tests it). */
export function phoneRoutes(home: string, uiDir: string, stream?: Route): Route[] {
  return [...(stream === undefined ? [] : [stream]), haltRoute(home), decisionsRoute(home), tasksRoute(home), inboxRoute(home), capturesRoute(home), captureSortRoute(home), pushRoute(home), staticRoute(uiDir)];
}

export async function serve(options: ServeOptions): Promise<Serving> {
  const bus = new EventBus();
  const registry = new Registry(bus);
  const live = new LiveParts();
  const plugins = options.plugins !== false;
  const claude = { home: options.home, live, ...(options.projectsDir === undefined ? {} : { projectsDir: options.projectsDir }) };
  if (plugins) {
    registry.register(createClaudeCodePlugin(claude));
    await registry.enable("claude-code");
  }
  // The address a tool was connected at from the + button (P6-144) is used at the next start too.
  const savedAt = readTools(options.home).addresses;
  const toolAt = new Map<string, string>();
  const repoAlerts = new RepoAlerts(options.home, bus);
  const agentsRepo = createAgentsRepoPlugin({ home: options.home, onRead: (v) => repoAlerts.onRead(v), ...(options.agentsRepoGh === undefined ? {} : { gh: options.agentsRepoGh }) });
  if (plugins) {
    registry.register(agentsRepo);
    await registry.enable("agents-repo");
  }
  const paperclipAt = savedAt["paperclip"];
  if (plugins && options.paperclip !== false) {
    registry.register(createPaperclipPlugin({ home: options.home, live, ...(paperclipAt === undefined ? {} : { baseUrl: paperclipAt }) }));
    await registry.enable("paperclip");
    toolAt.set("paperclip", new URL(paperclipAt ?? DEFAULT_BASE_URL).origin);
  }
  const openclawAt = options.openclaw ?? (savedAt["openclaw"] === undefined ? undefined : savedAt["openclaw"].replace(/^http:/, "ws:"));
  if (plugins && openclawAt !== undefined) {
    registry.register(createOpenClawPlugin({ home: options.home, url: openclawAt, live }));
    await registry.enable("openclaw");
    toolAt.set("openclaw", new URL(openclawAt.replace(/^ws:/, "http:")).origin);
  }
  // Turn the adapter of a found tool on at the address that answered (the + button, P6-144). Never by itself.
  const connectTool = async (id: string, address: string): Promise<void> => {
    if (!plugins || (id !== "paperclip" && id !== "openclaw")) throw new Error("this tool cannot be connected here");
    if (registry.state(id) !== undefined) await registry.unregister(id);
    registry.register(id === "paperclip" ? createPaperclipPlugin({ home: options.home, live, baseUrl: address }) : createOpenClawPlugin({ home: options.home, live, url: address.replace(/^http:/, "ws:") }));
    await registry.enable(id);
    toolAt.set(id, address);
  };
  // The chat channel (P6-023): Telegram long polling when the human saved a bot token; the core pairs, drops or
  // answers each message (P6-022, P6-024, P6-088). No token, no polling.
  const phoneCodes = new PairingCodes(); // the code shown in Settings, Phone also pairs a chat (the first message that is the code)
  const unlisten = listenChannels(options.home, bus, phoneCodes, (m) => { repoAlerts.remember(m.chat, m.chatId); return handleChannelMessage(options.home, bus, m); });
  if (plugins) {
    registry.register(createTelegramPlugin({ home: options.home }));
    await registry.enable("telegram");
  }
  // A server given its own projects folder (demo, tests) reads the settings beside it, never the user's real file.
  const settingsFile = options.projectsDir === undefined ? connectFile() : path.join(path.dirname(options.projectsDir), "settings.json");
  const checks = checkContext(options.home, { live, settingsFile });
  const health = new Health(checks);
  const shared = new SharedRepairs(options.home); // the repairs of the community in this release (P6-102): they ask
  const repairs = new RepairEngine(checks, health, { shared: () => shared.remedies(), local: () => learnedRemedies(options.home) });
  const history = new IncidentHistory(options.home);
  closeCutSendings(options.home);
  // Sends only when the human chose "Always share" (P6-107); without that choice it reads one small file and stops.
  const sharing = new AutoShare(options.home, () => repairs.remedies);
  // An unknown fault goes to a lead session only after a yes (P6-101); then this looks for its report.
  const help = new UnknownFaults(options.home, repairs, history);
  // The register of open problems (P6-140): the page hears of each change on the live stream.
  const problems = new ProblemLog(options.home);
  useProblemLog(problems);
  // The watch of the active local model gateway (P6-132): looks only while a page is open and the local model is on.
  const gatewayAudit = new AuditLog(options.home);
  const watcher: GatewayWatch = new GatewayWatch({ home: options.home, pages: () => stream.pages(), onChange: () => stream.gatewayChanged(), audit: (e) => gatewayAudit.append({ actor: "zenarch", ...e }) });
  const stream = createStream(options.home, { health: () => healthView(options.home, repairs, history, shared, new Date(), sharing, help), gateway: () => watcher.view(), onPage: () => watcher.poke(), problems: () => problemsView(problems), plans: () => ({ plans: plansView(options.home) }) });
  problems.onChange = () => stream.problemsChanged();
  // A part that goes quiet raises its code once, and the return to sound clears it (P6-142).
  const notices = new HealthNotices(problems);
  const cause = options.guardian?.restartedAfter;
  if (cause === "crashed" || cause === "no-heartbeat") problems.report(cause === "crashed" ? "ZEN-GUARD-01" : "ZEN-GUARD-02");
  repairs.onRecord = (data, at) => {
    history.add(data, at);
    if (data.result === "repaired" && data.allowed === "alone") notices.repaired(data.part);
    stream.healthChanged();
  };
  options.guardian?.onRecorded?.(() => { history.reread(); stream.healthChanged(); });
  repairs.onRound = () => { notices.observe(repairs.state()); stream.healthChanged(); void sharing.tick(); };
  sharing.onChange = () => stream.healthChanged();
  help.onChange = () => stream.healthChanged();
  const cleaner = startDecisionCleaner(options.home);
  newKey(options.home); // a fresh answer key at each start (P2-119): answers signed before no longer count
  // Policy decisions the hooks wrote to their inbox go to the audit log every two seconds (P2-037).
  const policyInbox = startPolicyInbox(options.home);
  // The policy starts watching for three days, from the first start with no policy document (P2-115).
  try {
    ensureWatchStart(options.home);
  } catch {
    // silent: the hook reads a missing document as watching; the next start tries again
  }
  // Recurring tasks (P3-015): due tasks are created once a minute while the server runs, each audited.
  const schedulerAudit = new AuditLog(options.home);
  const recurring = startRecurring(options.home, (e) => schedulerAudit.append({ actor: "zenarch", ...e }));
  // Files an agent wrote with a secret in them (P4-060): one audit entry per journal line, once a minute.
  const pushes = startPushWatch(options.home);
  const modelChanged = (): void => void repairs.round(["model"]); // a model was connected or a chat changed: the Health page is right at once
  const chatProbe = startChatProbe(options.home, 5000, Date.now, modelChanged);
  const budgets = startBudgetStops(options.home, (e) => schedulerAudit.append({ actor: "zenarch", ...e }), () => fiveHour(options.home));
  const secrets = startSecretsAudit(options.home, (e) => schedulerAudit.append({ actor: "zenarch", ...e }));
  const port = options.port;
  const activity: Activity = { inFlight: 0, lastEnd: 0 };
  const pairing = new PairingBook(options.home);
  // Phone access (P6-003, P6-013, P6-014): one pairing code at a time, shared by the PC card and the /pair page.
  const uiDir = options.uiDir ?? UI_DIR;
  const phones = new PhoneControl(options.home, phoneCodes, () => phoneRoutes(options.home, uiDir, stream.route), (e) => schedulerAudit.append({ actor: "zenarch", ...e }));
  const lookAgain = (): void => void repairs.round(["sensors"]); // the Health page is right at once, not at the next round
  const routes = [stream.route, problemsRoute(problems), metricsRoute(options.home), timelineRoute(options.home), chatRoute(options.home), claudeChatRoute(options.home, { cli: fileURLToPath(new URL(`../cli/zenarch${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`, import.meta.url)) }), folderRoute(options.home), launchRoute(options.home), leadRoute(options.home), uploadRoute(options.home), assistantRoute(options.home, {}, { parts: (areas) => health.run(areas), claudeConnected: () => buildConnectPlan({ file: settingsFile }).state === "connected" }, watcher, () => repairs.state(), modelChanged), gatewayAskRoute(options.home), auditRoute(options.home), activityRoute(options.home), reportRoute(options.home), reviewRoute(options.home), decisionsRoute(options.home), autonomyRoute(options.home), trustedRoute(options.home), denyRoute(options.home), approvalsRoute(options.home), policyRoute(options.home), guardianRoute(options.home, options.guardian), repairRoute(options.home), repairRoute(options.home, undefined, () => stream.healthChanged()), healthRoute(options.home, repairs, history, shared, undefined, () => stream.healthChanged(), sharing, help), unknownRoute(help, () => stream.healthChanged()), shareRoute(options.home, repairs, sharing, undefined, () => stream.healthChanged()), budgetsRoute(options.home), haltRoute(options.home), forgetRoute(options.home), connectionsRoute(options.home, undefined, pairing), tasksRoute(options.home), handoffRoute(options.home), agentsRoute(options.home, settingsFile), locksRoute(options.home), attentionRoute(options.home), agentsRepoRoute(agentsRepo, { home: options.home, gh: options.agentsRepoGh ?? ghProgram(["gh"], 30_000) }), catalogRoute(), adaptersRoute(), recipesRoute(options.home), phoneRoute(options.home, phoneCodes, phones), inboxRoute(options.home), capturesRoute(options.home), captureSortRoute(options.home), botsRoute(options.home), connectClaudeRoute(options.home, {}, lookAgain), connectUndoRoute(options.home, () => connectFile(), lookAgain), toolsRoute(options.home, { connect: connectTool, options: { connected: (id, address) => (id === "claude-code" ? buildConnectPlan({ file: settingsFile }).state === "connected" : address !== undefined && registry.state(id) === "enabled" && toolAt.get(id) === address) } }), gatewayStartRoute(options.home)];
  // Plans (P7-094): the runner ticks accepted plans; each step is made and handed off through requestAction.
  // A step for "any" agent goes to the best live agent for its role by track record (P6-153); none leaves it to a new session.
  const pickAgent = (step: { role?: string }): string | undefined => step.role === undefined ? undefined : bestFor(step.role, registerView(options.home, new Date(), settingsFile).agents)?.id;
  const planner: PlanRunner = startPlanRunner(options.home, realPorts(options.home, { ctx: { handlers: { ...HANDLERS, "task.handoff": handoffHandlerWithLaunch(defaultHandoffDeps(options.home)) } }, pickAgent, records: () => recordsSince(options.home, new Date(Date.now() - 24 * 3600_000), new Date()) }), { changed: () => stream.plansChanged() });
  routes.push(planRoute(options.home, { register: () => registerView(options.home, new Date(), settingsFile).agents.map((a) => ({ id: a.id, name: a.name, mayLead: a.mayLead, ended: a.ended })), kick: planner.kick, changed: () => stream.plansChanged() }));
  let restart = (): void => undefined;
  const current = options.currentVersion;
  const checker = current === undefined ? undefined : createUpdateChecker({ home: options.home, current, activity, restart: () => restart() });
  if (checker !== undefined && current !== undefined) routes.push(updateRoute({ home: options.home, current, checker, restart: () => restart() }));
  else routes.push(updateDisabledRoute());
  routes.push(restartRoute(options.home, activity, () => restart()));
  const server = await startServer({
    home: options.home,
    ...(port === undefined ? {} : { port }),
    ...(options.token === undefined ? {} : { token: options.token }),
    ...(options.token === undefined ? {} : { liveToken: liveTokenReader(options.home, options.token) }),
    activity,
    connect: connectRoute(options.home, undefined, pairing),
    routes: [...routes, staticRoute(uiDir)],
  });
  await phones.restart();
  // After an install: stop this server (frees the port), start a detached one with the same
  // port and token, then exit. If the new one cannot start, nothing else is left running.
  restart = () => {
    void (async () => {
      await serving.stop();
      if (options.guardian !== undefined) {
        await options.guardian.renew(server.port);
        process.exit(0);
      }
      const entry = process.argv[1];
      if (entry !== undefined) {
        spawn(process.execPath, [entry, "serve", "--port", String(server.port), "--no-open"], { detached: true, stdio: "ignore", env: { ...process.env, [TOKEN_ENV]: server.token } }).unref();
      }
      process.exit(0);
    })();
  };
  checker?.start();
  // The checks run once the server answers, then at a slow pace (P6-095), and the engine repairs what it may (P6-096).
  keepCopies(options.home); // a document changed by hand while ZenArch was off gets its copy now (P6-098)
  live.onFault = (area) => repairs.signal(area);
  void repairs.start();
  help.start();
  watcher.start();
  const serving: Serving = {
    server,
    health,
    repairs,
    problems,
    get phone() {
      return phones.listener;
    },
    async stop(wanted = false) {
      if (wanted) stream.bye(); // before the phone listener closes
      unlisten();
      await phones.stop();
      checker?.stop();
      repairs.stop();
      help.stop();
      watcher.stop();
      cleaner.stop();
      policyInbox.stop();
      recurring.stop();
      secrets.stop();
      pushes.stop();
      chatProbe.stop();
      budgets.stop();
      planner.stop();
      planner.stop();
      stream.close();
      await server.close();
      if (problemLog() === problems) useProblemLog(undefined);
      for (const name of ["telegram", "openclaw", "paperclip", "agents-repo", "claude-code"]) if (registry.state(name) === "enabled") await registry.disable(name);
    },
  };
  return serving;
}

