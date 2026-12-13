# Security policy

ZenArch sits above your AI agents, so its security matters. Thank you for helping keep it safe.

## Supported versions
Supported: the latest 0.1.x release (public preview) and `main`. Older versions get no fixes.

## Reporting a vulnerability
**Do not open a public issue.**

Write to **rez.tahar.dz@gmail.com** with the subject `[ZenArch security]` (temporary address until the project has its own domain).

Once the repository is public, you can also use GitHub's private reporting: the **Security** tab, then **Report a vulnerability**.

Please include:
- what is affected and how to reproduce it;
- the impact you expect;
- any fix you suggest.

We aim to acknowledge reports quickly and to keep you informed until the fix is published. With your permission, we credit you in the release notes.

## Our security rules
- **Privacy fails closed:** if the allowed path breaks, ZenArch stops and warns; it never sends data elsewhere silently.
- **No credential handling we do not need:** ZenArch never stores subscription tokens, never routes a model through a proxy, and never rotates accounts.
- **Everything is logged:** every action ZenArch takes on your behalf goes to an audit log.
- **Least privilege:** each plugin (adapter, tab or sensor) declares its permissions and the core enforces them, so each gets the narrowest access that does its job. The policy engine and the deny list are never plugins.
- **No auto-update:** the app never updates itself.
- **Secrets redaction:** secrets are redacted before storage and display, from Phase 1.

## Supply chain
- GitHub Actions are pinned to full commit SHAs (the tag is kept in a comment); Dependabot proposes updates.
- Every workflow starts with `permissions: contents: read` and widens only the job that needs more.
- Checkouts do not persist git credentials.
- CodeQL scans the code, gitleaks scans for secrets, and a check verifies the DCO sign-off on every commit.
- Copied third-party code, if any, is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); code from FSL, BSL, SSPL or unlicensed projects is never copied.
