# P6-091: shared learning, repairs that travel between installations

Task [P6-091](../../tasks/phase-6.md), milestone M6-F. Status: design, written 16/12/2026 from an idea of the board: when one ZenArch learns a repair, everyone should be able to gain from it. Builds on [P6-090](P6-090-self-repair.md).

## Problem
A repair learned on one PC helps only that PC. The easy way to share, a server that collects data from every installation, breaks rule 5 (no telemetry, nothing leaves silently) and gives an attacker one place from which to reach every user.

## What others do
Read on 16/12/2026. Sharing what agents learn is not new, so ZenArch must not claim to be the first.
- [Evolver and EvoMap](https://github.com/EvoMap/evolver): agents publish learned assets to a hub. The hub is off until it is configured; the README says version 2 then publishes by itself unless told otherwise. A [study of the network](https://arxiv.org/pdf/2605.25815) describes a central hub and scores that agents give themselves.
- [SkillClaw](https://github.com/AMAP-ML/SkillClaw): a group shares a store of skills, and a model rewrites them from the collected sessions ([paper](https://arxiv.org/pdf/2604.08377)).

The study before P6-102 is done (16/12/2026), from the public README pages of both projects only, not from their code. Ideas only: nothing was copied or installed.
- **What we take:** an incoming repair waits in its own place. It never replaces or outranks a local remedy with the same id.
- **What we refuse:** a pool of raw sessions, publishing to a hub by itself, and commands inside a shared asset.

What ZenArch does differently: the score is a measured check and not the agent's own word; a person reviews every shared repair; there is no hub and no data collection; what is shared is data from a fixed list of steps, never code.

## Answer
The public repository is the meeting place. A repair travels as a small file, proposed openly, reviewed, and shipped to everyone with the next release.

```
this PC: a repair succeeds 5 times, each time checked
   -> ZenArch prepares a shared repair (a small JSON file) and shows it whole
   -> the human says yes
   -> it opens as a contribution on the project's GitHub page
   -> automatic checks, then a person reviews and merges
   -> the next release carries it to every installation
   -> there it starts as "asks" and earns trust from local results
```

## What is shared, and what never is

| Shared | Never shared |
|---|---|
| The part and its version, the symptom codes, the cause, the remedy as fixed steps, the check, the rollback | Names, paths, project names, messages, log lines, addresses, keys |
| Counts: tries, successes, rollbacks | When it happened, an installation id, anything that links two contributions |
| Operating system family, Node major version | The exact PC, user or place |

Every field has a fixed set of values or a number. Only the title and the reason are free text: they are written for the human to edit, at most 200 characters, and pass the secret scanner.

## Consent
1. **Each time (default).** A card says "this repair could help others", shows the exact file, and has Share, Not now and Never. Share opens the project's contribution page in the human's browser, already filled in. The human presses the last button there, signed in as themself. ZenArch holds no GitHub key and sends nothing.
2. **Always share (the board, 16/12/2026).** For people who want to help without a question each time. The human turns it on once, in Settings or on the card; it is off until then.
   - ZenArch sends through the GitHub tool (`gh`) the human already signed in to, under their own name. It stores no key. With no such tool it falls back to the first way, never to another channel.
   - Only a file that passes every automatic check is sent, at most 3 a week. A file with edited free text, or any finding of the secret scanner, waits for the human.
   - Each sending is an action in the policy engine and the audit log, with a notice that shows the exact file. Settings lists everything that was sent, with its link.
   - One click turns it off at once. The emergency stop also stops it.

The place in Settings is called **Help develop ZenArch**: what is shared and what never is, the three choices (Ask me each time, Always share, Never), and the list of what was sent. The setup wizard mentions it once, with nothing chosen in advance.

Nothing leaves before one of these two choices. There is no counting of people who refuse.

### As built (P6-107, the server half)
- **What is offered:** only a repair this PC learned by itself, from an unknown fault (P6-101). The core's own repairs are on every PC already, so nobody is asked about them.
- **The record** is `control/share.json`: the choice, what was refused or put off (30 days), and the last 100 sendings with the exact file, the link and how it ended. A damaged record offers and sends nothing.
- **Share now** returns the address of the project's form with the file in it. ZenArch sends nothing there, and it cannot know whether the last button was pressed, so it says "opened". A file too long for an address gives the empty form and the text to copy.
- **Always share opens an issue, not a pull request from a fork.** A pull request would put a copy of the repository and a branch in the person's account, and it needs the right to write code there. An issue needs the least and leaves one line in their account. A maintainer turns a good one into the file.
- **How it starts `gh`:** `gh auth status` first, then a search for an issue with the same id, then `gh issue create`. The arguments are a list, without a shell, and the text goes in through the standard input. The token variables of ZenArch's own environment are taken out, so only the person's own sign-in counts. ZenArch never asks `gh` for the token and keeps nothing of what it says about the account.
- **The decision:** each sending is the action `repair.share`, a publish of level 3, to this one repository. The stop, the deny lists and a rule of the person win. A publish always asks. For the person the click is the answer. For ZenArch the standing choice is, for this kind and this repository only, and it ends with the choice.
- **On screen (P6-103):** "Help develop ZenArch" in Settings, with one card at most. The Health page shows only a line that leads there. See [docs/ui.md](../ui.md).
- **Never twice by itself.** The record is written before `gh` starts. A crash or a timeout in the middle is kept as "unknown". A failed one comes back as a question.

| Route | Does |
|---|---|
| `GET /api/policy/share` | The choice, the repairs that could be shared with their exact file, and what was sent. Also `share` in `GET /api/health` and in the event `health` |
| `POST /api/policy/share` | `op`: `mode` (with `confirm: true`), `open`, `later`, `never`, `again`, `seen`. The person on the PC only, never a phone, never an agent (D3) |

## Getting in
- A contribution is one file, `repairs/<part>/<id>.json`, with a schema. The file holds step names from the core's list. It cannot hold a command, a path, an address or a level above 2. A level 3 or 4 repair is never accepted from outside.
- Automatic checks: the schema, the secret scanner, and a test that causes the fault in a temporary home, runs the repair, checks the result, then makes the check fail and sees the rollback.
- A maintainer reads and merges. Nothing is merged by a machine alone. The contributor is credited as for any other contribution.

### The file, as built (P6-102)
`src/core/repair/shared.ts` holds one checker, `checkShared`, for the loader, the maker and the CI script. Every field is a name from the core's own lists, a boolean or a count:

| Field | Holds |
|---|---|
| `v`, `id` | 1, and the symptom with 8 hex digits computed from the cause, the conditions and the steps: the same repair has the same id on every PC |
| `part`, `check`, `symptom`, `cause` | Names ZenArch knows; they must belong together |
| `when` | Optional: `copy`, `cut`, `far`, `silent`, each true or false |
| `steps`, `rollback` | 1 to 5 steps of that part, level 2 at most, never one that always asks, never the step of the policy documents; the rollback is always `undo-steps` |
| `counts` | `tries`, `successes` (5 to 20), `rollbacks`; they must add up |
| `version`, `os`, `node` | The major version of the part, the system family, the Node major version |
| `title`, `reason` | Plain English words, at most 200 characters: no digit, slash, symbol, address or long token, and the secret scanner |

The text must be exactly what ZenArch writes, so nothing hides in spaces, double fields or escapes. The maker builds it from the codes of the repair and the counts of its lesson, after five checked successes. The remedy's own id, its part's name and every time stay on the PC.

The automatic check is `node scripts/check-repairs.ts` (P6-104), run by `.github/workflows/checks.yml` for a pull request that touches `repairs/`, with read-only rights and no secret. A fault it cannot cause yet is refused with that reason. The guide for contributors is [repairs/README.md](../../repairs/README.md).

## Coming out
- Shared repairs arrive only inside a release, with the checks that protect a release. Never a live download.
- On a new PC a shared repair starts as "asks", whatever its record elsewhere. Its record elsewhere only decides the order among remedies that ask. Local results decide the rest (P6-090, part 5).
- As built: `src/core/repair/shared-load.ts` reads `repairs/` of the package once at start. A bad file is left out and listed on the Health page with the reason. A shared repair is tried after ZenArch's own cures. The switch is `POST /api/policy/repair/shared` with `{ on, id? }` (human only, audited; on also needs `confirm: true`). A damaged switch means off.
- The Health page says "learned here" or "from the community", with the link to the discussion. One click turns one off, or all of them.
- A repair that turns out to be bad is withdrawn in the next release, and any PC demotes it by itself after two failures.

## Threats

| Threat | Protection |
|---|---|
| A poisoned repair | Fixed steps only, level 2 at most, a person reviews, starts as "asks" |
| False success counts | The counts are a hint for the reviewer, never a reason to run alone |
| Many fake accounts pushing one repair | Number of contributions does not matter; review and tests do |
| Private data in a file | Fixed fields, the secret scanner on both sides, the human sees the whole file |
| A stolen release | The same protections as any release |

## Beyond repairs
The same road fits other improvements later: autonomy templates, recipes, bot profiles. Each needs its own schema and its own "never shared" list first. Repairs go first because their success can be measured.

## What ZenArch may say in public
Only after it works and a script can show it: "repairs itself, checks the result, learns, and shares what it learned with your consent". No "first", no "only", and no number that a script cannot regenerate (rule 11).
