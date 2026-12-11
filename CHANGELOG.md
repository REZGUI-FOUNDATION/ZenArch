# Changelog

All notable changes are listed here. Format inspired by [Keep a Changelog](https://keepachangelog.com/); versions follow [Semantic Versioning](https://semver.org/) (features raise the minor number, fixes the patch number).

This file is generated: do not edit it by hand. Add a fragment in [changelog.d/](changelog.d/README.md); `scripts/changelog.mjs` gathers the fragments at release time. Every line credits its author.

## [Unreleased]
Pending entries are the fragments in [changelog.d/](changelog.d/).

## [0.0.1] - 2026-12-11

### Added
- Pull request template with human-owner readiness and evidence, quieter AI review, Dependabot auto-merge for small updates, lock for old threads, contributor image and Scorecard badge (#11, thanks @reztahardz)
- AGENTS.md for every agent: entry points per tool, an intent list (wanted and refused), a size ladder and a step-by-step agent workflow; "Built with AI, proudly" in README and CONTRIBUTING (#12, thanks @reztahardz)
- Claude review, @claude for maintainers and a weekly comparison fact check, off by default behind ZEN_CLAUDE; README languages are English and Arabic (#13, thanks @reztahardz)
- ZenArch visual identity: the "command deck" logo (light and dark), a modern README hero with live badges, and a shorter, honest first screen (#15, thanks @reztahardz)
- Brand book and design tokens in docs/brand/, and a short README in Arabic (#16, thanks @reztahardz)
- Architecture and "how it works" diagrams in the brand style in the README, and the founder flag (#18, thanks @reztahardz)
- First public files: README, ROADMAP, CONTRIBUTING (DCO), CODE_OF_CONDUCT, SECURITY, AGENTS.md, CHANGELOG, issue and pull request templates, labels (thanks @reztahardz)
- Free bots and checks for security, dependencies, links, pull request hygiene and community upkeep, listed in docs/automation.md (thanks @reztahardz)
- Repository practices: changelog fragments, credit rules, roadmap by version, AGENTS.md as the single source of rules with thin CLAUDE.md and GEMINI.md, 12 labels, issue forms (bug, feature, adapter request), a 10-minute fix recipe, supply-chain workflows (SHA-pinned actions, CodeQL, gitleaks, Dependabot), a dated comparison page, llm.txt and THIRD_PARTY_NOTICES.md (thanks @reztahardz)
- Public roadmap with phases 0 to 10, measured exit conditions and a plugin adoption path (thanks @reztahardz)

### Changed
- Issue labels grouped by prefix (type/, area/, priority/, status/) with matching colours; templates, labeler, Dependabot and stale bot updated (#14, thanks @reztahardz)
