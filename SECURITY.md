# Security policy

ZenArch sits above your AI agents, can answer their permission requests, and can open a door for your phone. Its security matters. Thank you for helping keep it safe.
ZenArch 0.2 is a preview. It has had no outside security review yet (planned before 1.0).

## Supported versions
Supported: the latest 0.2.x release (public preview) and `main`. Older versions get no fixes.

## Reporting a vulnerability
**Do not open a public issue.**

Use GitHub's private reporting: open the **Security** tab of the repository, then **Report a vulnerability**.

Please include:
- what is affected and how to reproduce it;
- the impact you expect;
- any fix you suggest.

We aim to acknowledge reports quickly and to keep you informed until the fix is published. With your permission, we credit you in the release notes.

## What the code protects, and how
The full list of doors and guards is in [docs/threat-model.md](docs/threat-model.md); what is stored and sent is in [PRIVACY.md](PRIVACY.md). In short:
- **The cockpit server** listens on `127.0.0.1` only. It checks the `Host` and `Origin`, refuses cross-site requests, and needs a server token or its cookie. Changes are a `POST` on a fixed list of routes.
- **The phone door** is off by default. When on, it listens on one private address of your PC. Only paired phones get in, with a short list of routes, a rate limit, and no remembered approvals. Without a certificate it is plain HTTP, which is not encrypted.
- **The cockpit chat with Claude** runs your own installed, unmodified `claude` headless (`claude -p`) with an argument list and no shell, and without `CLAUDECODE`, `CLAUDE_CODE_*` (except the Git Bash path) and `ANTHROPIC_*` in its environment. ZenArch never reads or forwards your sign-in. Each permission request of a run goes through the policy engine and, when it must ask, becomes a card; no answer in two minutes is a deny ([docs/chat.md](docs/chat.md)).
- **The guardian** (restarts the server after a crash) uses a local pipe or socket, no port. Stopping it needs a proof made from the server token.
- **Hooks in Claude Code** (observer, file lock, decision, and the optional policy hook) are small scripts with no dependencies and no network.
- **The policy engine** decides for each tool call: allow, ask or deny. A fixed deny list holds in every mode, godmode included. It is not a plugin and nothing can replace it. The policy hook is installed only with `zenarch setup --policy`.

## Our security rules
- **Data that leaves is gated.** Every piece of data that leaves the core passes the send gate with a label from S0 to S3 and a ceiling for its destination. Secrets (S3) never go to a model. Each outgoing connection is listed in PRIVACY.md, with its default and how to turn it off. Optional features are off until you turn them on.
- **Fail open or closed, by design.** The observer, lock and decision hooks fail open: if they break, Claude Code goes on with its own permission prompt, and they never grant a permission by themselves. The policy hook fails closed (it denies when it cannot check). The send gate counts unlabelled data as S1, so it is held from any destination whose ceiling is lower.
- **Credentials.** ZenArch never reads or stores your Claude Code or subscription sign-in, never sets `ANTHROPIC_BASE_URL`, never routes a model through a proxy and never rotates accounts. It stores only the secrets you give it for its own features (a local gateway key, a Telegram bot token, an OpenClaw token) and the keys it makes itself (server token, answer key, phone and push keys), in the data folder, owner-only on POSIX and left out of `zenarch backup` where they are `*.key` files. The list is in PRIVACY.md.
- **Actions are logged.** Every action that passes through ZenArch (decisions, tasks, settings, phone, push, share, updates) goes to a hash-chained audit log that `zenarch audit verify` checks. Secrets and chat text are not written in it.
- **Least privilege for plugins.** Each plugin declares its permissions. A third-party plugin runs in its own process under Node's permission model (files, child processes), with a heap cap. Node 24's model does not limit the network, so a declared `net` permission is shown to you and is **not enforced**. It is a seat belt for code you trust, not a sandbox ([docs/plugin-isolation.md](docs/plugin-isolation.md)). The server does not load third-party plugins in this version [TO VERIFY]; `zenarch plugins check` and `accept` only review them. Bundled plugins run inside the core's process.
- **Emergency stop.** `zenarch halt` or the Stop button denies every pending request and every new action; resuming needs the human on the PC. A paired phone can stop but never resume.
- **No automatic update by default.** The update mode is `off`. Notify and auto modes ask the npm registry for the latest version number, at most once a day. Installing never happens without the mode you chose.
- **Secrets redaction.** Secrets are redacted before they are stored in the journal and before display. The scan is pattern based and cannot catch every secret.

## Known limits
Written so you can judge the risk. Details and issue links are in [docs/threat-model.md](docs/threat-model.md).
- An agent runs as your user, so file modes do not stop it from writing into the data folder. Answers to permission requests are signed with a key that changes at each start, and the policy hook (opt-in) denies such writes.
- On Windows, file modes do nothing; the data folder relies on the ACL it inherits. `zenarch doctor` warns if others may read it.
- The server token is kept in `auth-token` and `server.json` in the data folder. It is never written to `logs/server.log` (the background server prints the start address without it, and opening the log hides tokens an older version left there). Anyone who can read your data folder can use the cockpit. `zenarch token rotate` makes a new one.
- Godmode (Bypass permissions) lets an agent run most actions without asking. It still asks for spending, security settings and autonomy, and the fixed deny list holds. Use it only on a PC and in folders you trust.
- `zenarch channel` writes the system-wide Claude Code managed settings (after an admin prompt, with a backup) to allow the chat plugin. Review the plan it prints first.
- Not tried live yet: macOS and Linux desktop integration, a real phone, a real Telegram bot, a real GitHub share. See PRIVACY.md.

## Supply chain
- GitHub Actions are pinned to full commit SHAs (the tag is kept in a comment); Dependabot proposes updates.
- Every workflow sets its permissions at the top: `contents: read`, none (`{}`), or `read-all` for the Scorecard workflow. A job that needs more asks for it itself.
- Checkouts do not persist git credentials.
- CodeQL scans the code, gitleaks scans for secrets, OSV-Scanner and dependency review check dependencies, and a check verifies the DCO sign-off on every commit.
- Copied third-party code, if any, is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); code from FSL, BSL, SSPL or unlicensed projects is never copied.
