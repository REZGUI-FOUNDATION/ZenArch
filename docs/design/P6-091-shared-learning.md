# P6-091: shared learning, repairs that travel between installations

Task [P6-091](../../tasks/phase-6.md), milestone M6-F. Status: design, written 16/12/2026 from an idea of the board: when one ZenArch learns a repair, everyone should be able to gain from it. Builds on [P6-090](P6-090-self-repair.md).

## Problem
A repair learned on one PC helps only that PC. The easy way to share, a server that collects data from every installation, breaks rule 5 (no telemetry, nothing leaves silently) and gives an attacker one place from which to reach every user.

## What others do
Read on 16/12/2026. Sharing what agents learn is not new, so ZenArch must not claim to be the first.
- [Evolver and EvoMap](https://github.com/EvoMap/evolver): agents can publish learned assets to a hub, opt-in. A [study of the network](https://arxiv.org/pdf/2605.25815) describes a central hub and scores that agents give themselves.
- SkillClaw ([listing](https://hermesatlas.com/projects/AMAP-ML/SkillClaw)): pools skills across several agent tools `[TO VERIFY]` in its own repository.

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
2. **Always share (later, off by default).** For people who turn it on in Settings: ZenArch sends through the GitHub tool the human already signed in to, tells what it sent, and keeps the list. It waits for the board and for experience with the first way.

Nothing is prepared or shown until the human turns the feature on or meets the first card. There is no counting of people who refuse.

## Getting in
- A contribution is one file, `repairs/<part>/<id>.json`, with a schema. The file holds step names from the core's list. It cannot hold a command, a path, an address or a level above 2. A level 3 or 4 repair is never accepted from outside.
- Automatic checks: the schema, the secret scanner, and a test that causes the fault in a temporary home, runs the repair, checks the result, then makes the check fail and sees the rollback.
- A maintainer reads and merges. Nothing is merged by a machine alone. The contributor is credited as for any other contribution.

## Coming out
- Shared repairs arrive only inside a release, with the checks that protect a release. Never a live download.
- On a new PC a shared repair starts as "asks", whatever its record elsewhere. Its record elsewhere only decides the order among remedies that ask. Local results decide the rest (P6-090, part 5).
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
