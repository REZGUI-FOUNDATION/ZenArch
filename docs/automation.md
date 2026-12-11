# Repository automation

Free bots and checks that keep this repository safe and tidy, so humans spend time on decisions. None of them can approve, merge or push to `main`; the maintainers do that.

Every workflow follows the same supply-chain rules: actions pinned to a full commit SHA (tag in a comment, updated by Dependabot), least-privilege permissions, and `persist-credentials: false`.

## Checks on every pull request
| What | Tool | File | Blocks merge? |
|---|---|---|---|
| Changelog fragments, README length, file size (warning over 600 lines, error over 800) | own scripts | `.github/workflows/checks.yml` | yes |
| Type check and tests on Windows, macOS and Linux, Node 24 and 26 | `tsc`, `node:test` | `.github/workflows/test.yml` | not yet [TO COMPLETE]: add to the ruleset |
| DCO sign-off on every human commit | own script | `.github/workflows/checks.yml` | yes |
| Secrets in the full git history | [gitleaks](https://github.com/gitleaks/gitleaks) CLI | `.github/workflows/gitleaks.yml` | yes |
| Code vulnerabilities | [CodeQL](https://codeql.github.com) | `.github/workflows/codeql.yml` | yes |
| Workflow security (permissions, injection, pinning) | [zizmor](https://github.com/zizmorcore/zizmor) | `.github/workflows/workflow-security.yml` | on workflow changes |
| New dependencies: advisories and licences | [dependency-review-action](https://github.com/actions/dependency-review-action) | `.github/workflows/dependencies.yml` | when a manifest changes (needs the repository's Dependency graph turned on) |
| Known vulnerabilities (osv.dev) | [OSV-Scanner](https://github.com/google/osv-scanner-action) | `.github/workflows/dependencies.yml` | when lockfiles exist |
| Broken links in Markdown | [lychee](https://github.com/lycheeverse/lychee-action) | `.github/workflows/docs-links.yml` | on docs changes |
| Conventional Commits pull request title | [action-semantic-pull-request](https://github.com/amannn/action-semantic-pull-request) | `.github/workflows/pr-hygiene.yml` | yes |
| Path labels | [labeler](https://github.com/actions/labeler) | `.github/labeler.yml` | no |
| AI review comments, once per pull request (bot pull requests skipped) | [CodeRabbit](https://coderabbit.ai) app | `.coderabbit.yaml` | no (comments only) |
| AI review by Claude when a pull request opens (forks and bots skipped; replaces CodeRabbit's automatic review once on) | [claude-code-action](https://github.com/anthropics/claude-code-action) | `.github/workflows/claude-review.yml` | no (comments only) |

## Scheduled and event jobs
| What | Tool | When |
|---|---|---|
| Security posture score (public) | [OpenSSF Scorecard](https://github.com/ossf/scorecard-action) | push to `main`, weekly |
| Dependency and action updates (7-day cooldown) | Dependabot | weekly |
| Auto-merge Dependabot patch and minor updates once the ruleset's required checks pass (kill switch for new requests: variable `ZEN_AUTOMERGE_DEPS=false`; cancel a pending one with `gh pr merge --disable-auto <number>`) | [fetch-metadata](https://github.com/dependabot/fetch-metadata) + `gh` | `.github/workflows/dependabot-automerge.yml` |
| Lock issues and pull requests closed for 90 days | [lock-threads](https://github.com/dessant/lock-threads) | daily |
| Welcome first issue and first pull request | [first-interaction](https://github.com/actions/first-interaction) | on open |
| Mark, then close, inactive items (exempt: security, blocked, good first issue, help wanted, milestones) | [stale](https://github.com/actions/stale) | daily |
| Software bill of materials on each release | [sbom-action](https://github.com/anchore/sbom-action) | release published |
| `@claude` in issues and pull requests (users with write access only) | claude-code-action | on comment |
| Weekly fact check of the comparison page (opens at most one issue) | claude-code-action | Mondays |
| Credit every kind of contribution in README | [all-contributors](https://allcontributors.org) app | comment `@all-contributors please add @name for code` |

How to stop each automation without editing code:
- **Workflows:** disable the workflow in the Actions tab, or use its kill-switch variable where one exists.
- **CodeRabbit and all-contributors apps:** suspend or uninstall them in the organization settings, under GitHub Apps.
- **Dependabot updates:** pause them in the repository's Insights, Dependency graph, Dependabot tab, or remove `.github/dependabot.yml`.

## Not used, and why
- **Renovate**: Dependabot already updates dependencies; two updaters open duplicate pull requests.
- **Release Drafter**: release notes come from `changelog.d/` fragments (`scripts/changelog.mjs`).
- **AI agents with a subscription token in CI**: never. The Claude workflows use an API key the maintainers pay for (decision of 11/12/2026); AGENTS.md rule 4 covers the product, not CI. All Claude workflows stay off unless the repository variable `ZEN_CLAUDE=true` (kill switch).
- **Qodana, Playwright, Promptfoo, MCP-Scan, Trivy**: added when there is code, a UI, prompts, MCP configs or containers to test.
