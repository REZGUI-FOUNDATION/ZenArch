# P5-005: install in two commands, and the install wizard

Task [P5-005](../../tasks/phase-5.md), milestone M5-E. Status: design, written 15/12/2026 by the phase 5 cloud run. Includes the install wizard the board added to phase 5 on 14/12/2026 ([ROADMAP.md](../../ROADMAP.md)).

## What exists
- `site/install.sh` and `site/install.ps1` check Node.js, run npm and start ZenArch ([README.md](../../README.md), "Install").
- The `package` job in `.github/workflows/platforms.yml` packs the tarball, installs it with those scripts on Ubuntu, Windows and macOS, and runs `zenarch --version`, `zenarch doctor` and `zenarch status`.
- Gap: the CI runners already have Node.js. "Clean" is not tested: a machine with no Node.js, and the Windows path that installs Node.js with winget.

## Part A: two commands on a clean machine
Options:
1. **Hide Node.js on the runner** (remove it from `PATH` in that job) and let the installer find it missing. Cheap; tests the "print the command and stop" path on macOS and Linux and the winget path on Windows [TO VERIFY winget on the Windows runner].
2. **A container with no Node.js** for Linux (CI only; rule 3 is about the core, not CI).
3. **Real clean VMs.** Not available in GitHub-hosted CI.

Recommendation: 1 on all three systems plus 2 on Linux. "Two commands" means: (1) install Node.js with the command the installer prints, (2) run the installer. On Windows the installer does both after one Y/n.

## Part B: the install wizard
Board decision of 14/12/2026: pick a tool, answer its questions (which agent, which sign-in, which permissions); ZenArch installs, sets up and tests it, and says "ready" only when the tests pass; each tool is a recipe inside a plugin, with rollback.
- **Recipe** (data, in a plugin): name, questions, steps (`check`, `install`, `configure`, `test`), each step a command with fixed arguments and the answers inserted as separate arguments (never through a shell), and an `undo` for each step.
- **Runner** in the core: shows each step's exact command before it runs; runs only after the human confirms (board question Q12 decides per step or per recipe); writes every step to the audit log; on a failed step runs the `undo` steps in reverse.
- **"Ready"** only when the recipe's `test` steps pass. Otherwise the screen shows the failing step and its output (redacted).
- **Never:** a recipe that asks for an API key or a subscription token, sets `ANTHROPIC_BASE_URL`, or runs `claude -p` (rule 4). The plugin check (`docs/plugin-check.md`) refuses such recipes by pattern; a human review still applies.
- First recipe: Claude Code's hooks for ZenArch (what `zenarch setup` does today), so the wizard starts with a recipe whose steps already exist and have tests.

## Security under the policy engine and rule 14
Each step is an action of kind `run-command` under the policy engine (P2-032); the deny list (L4) applies. Recipes come only from accepted plugins (lock and tree hash, P4-002). No step runs as administrator unless the human starts it so.

## Tests
Part A: the CI jobs above. Part B: a fake recipe with a failing step rolls back in reverse; a recipe with a forbidden pattern is refused; answers with spaces or quotes reach the command as one argument; "ready" is never shown when a test step fails.

## Split
Rows P5-031 to P5-037 in [tasks/phase-5.md](../../tasks/phase-5.md). Confirm per step or per recipe: board question Q12.
