# Changelog fragments

Each pull request adds **one small Markdown file** here instead of editing `CHANGELOG.md`. Parallel pull requests, from humans or agents, never conflict. At release time, `scripts/changelog.mjs` gathers the fragments into `CHANGELOG.md` and deletes them.

## Where and how
- Folder = type of change, as in [Keep a Changelog](https://keepachangelog.com/): `added/`, `changed/`, `fixed/`, `removed/`, `security/`.
- File name: `<pr-number>-<short-slug>.md` when you know the pull request number (`12-hooks-reader.md`), otherwise `<short-slug>.md`. Lowercase letters, digits and hyphens only.
- Content: **one line**, written for users, ending with the credit: `(thanks @github-name)`. Several authors: `(thanks @a, @b)`.

Example, `changelog.d/added/12-hooks-reader.md`:

```
Read Claude Code session status from its official hooks, without spending tokens (thanks @someone)
```

The release script turns it into `- Read Claude Code session status ... (#12, thanks @someone)`.

## Commands
- `node scripts/changelog.mjs check`: validate every fragment (also run in CI).
- `node scripts/changelog.mjs build --version 0.1.0`: show the new changelog section (dry run).
- `node scripts/changelog.mjs build --version 0.1.0 --write`: write it into `CHANGELOG.md` and delete the fragments. If the newest section is already that version (built but not tagged yet), the new fragments are added to it instead of a second heading.
- `node scripts/changelog.mjs stats [--since <tag>]`: "Release by the numbers" and contributors, from git.
