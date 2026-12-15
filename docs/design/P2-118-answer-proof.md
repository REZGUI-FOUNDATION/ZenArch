# P2-118: how the decision hook knows an answer came from the server

Task [P2-118](../../tasks/phase-2.md), issue [#331](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/331), milestone M2-C. Status: question Q1 in [BOARD_QUESTIONS_P2.md](BOARD_QUESTIONS_P2.md), answered by the board's standing answer of 15/12/2026 (take the recommendation). The code comes with P2-119 and P2-120.

## Problem
The decision hook (`src/sensors/decide.mjs`) waits for `<home>/decisions/answers/<id>.json` and accepts any file there that says `allow` or `deny`. The id is readable in `<home>/decisions/pending/`. Agent tools run as the same OS user as ZenArch, so the owner-only file modes do not stop them. An agent that can write outside its project could approve its own permission request.

The same holds for every file in the data home, and for the server token in `<home>/auth-token`.

## What no option changes
An agent with the user's full rights can do anything the user can do. It can read every file the hook reads, write every file the server writes, stop the server, edit Claude Code's settings, or remove the hook. No design inside the same user account makes forgery impossible. The real walls are outside ZenArch:
- the agent tool's own permission flow (a write outside the project, or a shell command, asks the human unless the human allowed it before);
- running the agent in a sandbox or as another OS user. Claude Code has a sandbox for shell commands that limits the folders they can write [TO VERIFY: which folders by default, on each OS, in its docs].

The aim here is smaller: a forged answer must take more than one plain file write, the policy hook must refuse each step it can see, and a failed attempt must leave a trace.

## Options

| | Option | What it does | What it does not protect against |
|---|---|---|---|
| A | Keep as is | Any valid answer file is obeyed | A single write of one small file |
| B | HMAC with a key file | The server makes a fresh 32-byte key at each start, in `<home>/decisions/answer.key` (owner-only). Each answer carries `mac = HMAC-SHA256(key, id, behavior, message)`. The hook reads the key and obeys only an answer whose mac matches; otherwise it falls back to the native prompt and logs the attempt | An agent that reads the key file and then writes the answer. A script that does both in one run passes the policy hook, because the hook reads command text only |
| C | Check the audit chain | The hook obeys an answer only when the audit log has a matching `decision.answer` entry | The chain uses hashes without a key, so an agent can append a valid entry. The hook would also read a growing file on every answer |
| D | Answer over loopback | The hook asks the server over `127.0.0.1` and gets the answer on the same connection; no answer file | An agent that reads `<home>/auth-token`, or stops the server and listens on its port. It also changes the hook's transport and needs the server to be up, which is more code than this row |
| E | Another OS user or a sandbox | ZenArch, or the agent, runs as another user or in a sandbox, so the data home is out of the agent's reach | Nothing inside ZenArch; it is a setup choice of the user, and on Windows it needs ACL work [TO VERIFY], see issue #332 |

## Recommendation: B, with the policy deny rules
1. **P2-119 (build).** The server writes `decisions/answer.key` at start (temp file + rename, owner-only, new key each start, old answers no longer valid). `writeAnswer()` adds `mac` (hex). `decide.mjs` reads the key when an answer appears, compares in constant time, and obeys only a matching mac. A missing key, a missing or wrong mac: no output, exit 0 (fail open, as today), and one journal line `decision.refused` with the id and the reason, no file content. The sitrep and the audit view can show it later.
2. **P2-120 (deny rules).** The fixed deny case D2 already refuses writes under `<home>/decisions/`. Add a read of `decisions/answer.key` and of `auth-token` to the cases the policy hook refuses, and the matching `Read` rules to `permissions.deny` written by `zenarch setup --policy`. Needs P2-116 (the policy run's setup row) so the two runs do not edit the same file at once.
3. Nothing installs either hook by default. The live check P2-117 stays with the board.

Why B and not D: B keeps the hook on files (no network code in a sensor), costs one small read per answer, and makes a forgery need two separate actions (read the key, write the answer), each one a D2 case the policy hook refuses when it sees it. D is stronger against a plain file write but still falls to an agent that reads the token, and it is a larger change. D can follow later if the live check shows a need.

## What stays possible, plainly
With B and the deny rules in place, an agent that runs with the user's own rights can still:
- run a script, or a program it wrote, that reads the key and writes a valid answer in one step: the policy hook sees only the command line, not what the script does inside;
- edit Claude Code's settings to remove the hooks, stop the ZenArch server, or change files of the data home through any route the policy hook does not parse;
- read the server token in `<home>/auth-token` through such a route and call the answer route like the browser.

Each of these first needs the agent tool to run that script or command. In Claude Code's normal modes that is a permission request, which reaches the card or the native prompt. In `bypassPermissions` (godmode) it is not, so godmode stays a choice the human makes knowing this. `docs/threat-model.md`, open risk 1, keeps this text.

## Sources
Claude Code docs, read 15/12/2026: [hooks](https://code.claude.com/docs/en/hooks) (PermissionRequest decision control), [permissions](https://code.claude.com/docs/en/permissions) (deny rules), [permission modes](https://code.claude.com/docs/en/permission-modes).
