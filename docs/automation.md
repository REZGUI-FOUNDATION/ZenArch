# Repository automation

Free bots and checks that keep this repository safe and tidy, so humans spend time on decisions. None of them can approve, merge or push to `main`; the maintainers do that.

Every workflow follows the same supply-chain rules: actions pinned to a full commit SHA (tag in a comment, updated by Dependabot), least-privilege permissions, and `persist-credentials: false`.

## Checks on every pull request
| What | Tool | File | Blocks merge? |
|---|---|---|---|
| Changelog fragments, README length, file size (warning over 600 lines, error over 800) | own scripts | `.github/workflows/checks.yml` | yes |
| Type check and tests on Windows and Linux, Node 24 and 26 | `tsc`, `node:test` | `.github/workflows/test.yml` | yes |
| macOS tests, the packed package and the installers | `node:test`, own scripts | `.github/workflows/platforms.yml` | no: every three hours on `main`, and on changes to the package, the installers or the CLI |
| DCO sign-off on every human commit | own script | `.github/workflows/checks.yml` | yes |
| Secrets in the full git history | [gitleaks](https://github.com/gitleaks/gitleaks) CLI | `.github/workflows/gitleaks.yml` | yes |
| Code vulnerabilities | [CodeQL](https://codeql.github.com) | `.github/workflows/codeql.yml` | no; skipped when only docs change |
| Workflow security (permissions, injection, pinning) | [zizmor](https://github.com/zizmorcore/zizmor) | `.github/workflows/workflow-security.yml` | on workflow changes |
| New dependencies: advisories and licences | [dependency-review-action](https://github.com/actions/dependency-review-action) | `.github/workflows/dependencies.yml` | when a manifest changes (needs the repository's Dependency graph turned on) |
| Known vulnerabilities (osv.dev) | [OSV-Scanner](https://github.com/google/osv-scanner-action) | `.github/workflows/dependencies.yml` | when lockfiles exist |
| Broken links in Markdown | [lychee](https://github.com/lycheeverse/lychee-action) | `.github/workflows/docs-links.yml` | on docs changes |
| Conventional Commits pull request title | [action-semantic-pull-request](https://github.com/amannn/action-semantic-pull-request) | `.github/workflows/pr-hygiene.yml` | yes |
| Path labels | [labeler](https://github.com/actions/labeler) | `.github/labeler.yml` | no |
| AI review comments, once per pull request (bot pull requests skipped) | [CodeRabbit](https://coderabbit.ai) app | `.coderabbit.yaml` | no (comments only) |
| AI review by Claude, on demand: add the label `claude-review` (forks skipped) | [claude-code-action](https://github.com/anthropics/claude-code-action) | `.github/workflows/claude-review.yml`, instructions in `.github/claude-review.md` | no (one comment, no threads) |

## Scheduled and event jobs
| What | Tool | When |
|---|---|---|
| Security posture score (public) | [OpenSSF Scorecard](https://github.com/ossf/scorecard-action) | push to `main`, weekly |
| Dependency and action updates (7-day cooldown) | Dependabot | weekly |
| Auto-merge Dependabot patch and minor updates once the ruleset's required checks pass (kill switch for new requests: variable `ZEN_AUTOMERGE_DEPS=false`; cancel a pending one with `gh pr merge --disable-auto <number>`) | [fetch-metadata](https://github.com/dependabot/fetch-metadata) + `gh` | `.github/workflows/dependabot-automerge.yml` |
| Lock issues and pull requests closed for 90 days | [lock-threads](https://github.com/dessant/lock-threads) | daily |
| Welcome first issue | [first-interaction](https://github.com/actions/first-interaction) | on open |
| Mark, then close, inactive items (exempt: security, blocked, good first issue, help wanted, milestones) | [stale](https://github.com/actions/stale) | daily |
| Software bill of materials on each release | [sbom-action](https://github.com/anchore/sbom-action) | release published |
| `@claude` in issues and pull requests (users with write access only) | claude-code-action | on comment |
| Weekly fact check of the comparison page (opens at most one issue) | claude-code-action | Mondays |
| Credit every kind of contribution in README | [all-contributors](https://allcontributors.org) app | comment `@all-contributors please add @name for code` |

How to stop each automation without editing code:
- **Workflows:** disable the workflow in the Actions tab, or use its kill-switch variable where one exists.
- **CodeRabbit and all-contributors apps:** suspend or uninstall them in the organization settings, under GitHub Apps.
- **Dependabot updates:** pause them in the repository's Insights, Dependency graph, Dependabot tab, or remove `.github/dependabot.yml`.

## Auto runs on the map (P1-089)
When the assistant carries tasks on its own without the board, the centre of the network map glows blue ("Auto run"). The only source is a recorded run; ZenArch never guesses it from activity.
- An unattended runner (for example the night run that takes tasks with `node scripts/tasks.mjs next`) calls `zenarch run start --by night-run --task <id>` before it works and `zenarch run end` when it stops. `start` prints the run id; `end` with no id ends every active run.
- Each call goes through the event bus (the payload is checked), then the audit log (actor `automation`), then the journal (`autorun.start`, `autorun.end`, source `zenarch`). The situation report lists the active runs (`autoRuns`, and an "Auto runs" section in Markdown); the map passes them to `overall()`.
- A run with no end stops counting after `--minutes` (default 120, at most 1440), so a crashed runner never keeps the map blue.
- Not a source, and why: the hook sensors cannot tell an unattended session from one the board watches (nothing in the hook payload says so), and the task board script runs in the repository, not in the ZenArch home.
- Blue ranks below "needs you" and "stuck", so in the demo (which always has an agent error) the centre stays red; see it with a clean home and `zenarch run start --home <dir>`.

## Not used, and why
- **Renovate**: Dependabot already updates dependencies; two updaters open duplicate pull requests.
- **Release Drafter**: release notes come from `changelog.d/` fragments (`scripts/changelog.mjs`).
- **AI agents with a subscription token in CI**: never. The Claude workflows use an API key the maintainers pay for (decision of 11/12/2026); AGENTS.md rule 4 covers the product, not CI. The review on demand has its own kill switch, `ZEN_CLAUDE_REVIEW=true`; the other Claude workflows stay off unless `ZEN_CLAUDE=true`. Each review stops at a fixed cost (`MAX_USD` in the workflow) and its comment says what it cost.
- **Qodana, Playwright, Promptfoo, MCP-Scan, Trivy**: added when there is code, a UI, prompts, MCP configs or containers to test.
