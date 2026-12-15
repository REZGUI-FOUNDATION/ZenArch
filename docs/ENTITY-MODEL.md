# ZenArch entity model

**The one shared language of the core.** Every plugin, from a coding-agent adapter today to a thermostat plugin one day, describes the world with the same few words. That is how a new kind of thing joins ZenArch **without changing the core**.

> Status (13/12/2026): a design document. Parts marked *built* exist in `src/core/`; the rest is the plan, drawn from the roadmap. The real interfaces are extracted from working adapters, not invented ahead of them (roadmap rule 10). Approved by the maintainers on 13/12/2026.

## 1. The words
| Word | What it is | Example | State |
|---|---|---|---|
| **Resource** | Anything ZenArch can see or act on | a session, an agent, a repository, a server, later a camera or a car | Sessions: *built* (part 1.6) |
| **Capability** | What a resource can do, as declared by its plugin | `observe`, `start`, `stop`, `rollback`, `lock` | planned (phase 1 contract) |
| **Action** | One concrete request to use a capability | "stop session 42", "open the garage" | planned (phase 2) |
| **Event** | A fact that happened, reported upward | `session.start`, `tool.failed` | *built* (`src/core/events.ts`, journal) |
| **Command** | An action on its way down, after the policy engine said yes | the approved "stop session 42" | planned (phase 2) |
| **Session** | One run of an agent, with a beginning and an end | one Claude Code conversation | *built* |
| **Identity** | Who or what is behind something | the human, an agent, a plugin, a device | planned |
| **Connection** | How a plugin reaches a resource | hooks, files, MCP, an HTTP API, later MQTT | planned (adapter manifest) |
| **Effect** | What an action changed, and whether it can be undone | "3 files edited, undo: git", "mail sent, undo: none" | planned (phases 3 and 7) |

## 2. Families of plugins
A family is a **role**, never a product. Products appear only as examples.

| Family | Role | Manifest kind | State |
|---|---|---|---|
| Harnesses | Interactive agent sessions on your machine | `adapter-harness` | First adapter *built* |
| Orchestrators | Agent companies with tasks and approvals | `adapter-orchestrator` | Phase 1 (read) |
| Providers and gateways | Models and the routers in front of them | `adapter-provider` | Phase 5 and 7 |
| Bots and channels | Chat bots, mail, webhooks | `adapter-bot` | Phase 6 |
| Your computer | Files, git, logs, schedules | sensor plugins | Sensors *built* |
| **Devices and places** | Home, cameras, energy, network, vehicles, machines | `adapter-device` | **Phase 9**: observe only *built* (`src/core/devices.ts`) |

**Devices and places are first-class in the design today**, even though their plugins come later: nothing in the core may assume that a resource is an AI agent. A plugin may group families under four sectors (intelligence, digital, infrastructure and data, physical) in the registry; the screen itself never grows one tab per sector.

## 3. Two buses: events never act
- **The event bus carries facts upward.** An event never executes anything, whoever sends it. A camera, a bot or a crashed agent can flood events; none of them gains control by doing so.
- **The command path carries actions downward**, and only through the policy engine (`bail` mode in `src/core/events.ts` lets a policy stop an action). There is no other way down.
- Every command records its **source**: human, model, agent, automation or device.

## 4. Risk is per action, not per agent
The same agent may edit a file freely and still need you to publish a site. The policy engine gives each action a level:

| Level | Meaning | Example |
|---|---|---|
| L0 | Read only | read a status, a log |
| L1 | Allowed in advance by your settings | edit files in a project you trust |
| L2 | Needs your approval each time | push, publish, send a message |
| L3 | High real-world effect: approval plus a shown effect | spend money, change permissions or hooks, open a door, move a device, place a trade |
| L4 | Never from a model | anything on the fixed deny list; safety-critical control stays with the device's own safety system |

The approval card shows **what will change** before you decide (the effect), and keeps the suggestion apart from the execution. Classification starts in phase 2; the full ladder lands in phase 4. **L4 is the deny list, and it is never a plugin.** The contract: [design/P2-030-policy-engine.md](design/P2-030-policy-engine.md).

## 5. Resources are linked
A light graph, kept as one table of links in the SQLite index: company → project → session, agent, repository, server, later device. It lets one order cover "project A, its agents and its server". Seed in phase 1 (projects), used by orders in phase 3, drawn as a graph with the Second Brain in phase 8.

## 6. Locks
Two agents must not edit the same file at once. A resource can be **locked** for one holder for a limited time, then handed over safely. Designed with the phase 1 contract, enforced in phase 3 together with the cap on concurrent delegated leads.

## 7. Two kinds of stored data
- **The index** is rebuildable: delete it and ZenArch rebuilds it from the append-only journal.
- **The control state** is not: your tasks, approvals, policies and links between resources. It is kept apart from the index, is exportable, and is never lost by a rebuild. *Built* (`src/core/control.ts`, `<home>/control/`; see [control-state.md](control-state.md)).

## 8. What each adapter really supports
Every adapter declares an honest **compatibility matrix**: discover, observe, start, stop, continue, approve, rollback. Each cell is yes, no, or "not recorded" with the reason. The connection screen (phase 5) shows it, so nobody is promised what a tool cannot do.

## 9. Receipts
Every finished action leaves a receipt: who asked, what ran, the evidence, the effect, and **whether it can be undone, and how**. Undo is honest: a file edit can be reverted with git; a sent mail cannot. ZenArch shows the native undo of each tool; it does not invent its own.

## 10. Glossary
| Term | Meaning here |
|---|---|
| Model | The AI that thinks (for example Claude, GPT, Gemini) |
| Provider | Who serves a model |
| Agent | A model with tools and a goal |
| Harness | The program an agent runs in on your machine (for example Claude Code) |
| Orchestrator | A system that runs many agents as a company |
| Bot | An agent that lives in a chat or a channel |
| Lead | The agent ZenArch appoints to lead a task; ZenArch itself never leads |
| Plugin | Any part outside the five-part core |
| Device | A physical thing with a plugin (phase 9) |

One product can play several roles. Claude, for example, is a model, the engine of a harness (Claude Code) and an agent; ZenArch keeps the three apart.
