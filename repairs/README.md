# Shared repairs

A repair that one ZenArch learned, so that others can use it. Each one is a small file of data, `repairs/<part>/<id>.json`. It names steps that ZenArch already has. It holds no code, no command, no path and no address.

The folder is empty for now. Files here go out with the next release. On another PC a shared repair **asks before it runs**, whatever its record says, and the person there can turn it off.

## Offer a repair
1. ZenArch shows the exact file once a repair worked five times on your PC, each time confirmed by its own check. You do not write the file by hand.
2. Read the whole file. Only `title` and `reason` are free text. Keep them to plain English words, with no name, no number and no link.
3. Open the [shared repair form](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/new?template=shared_repair.yml) and paste the file, or open a pull request that adds it at the path in the file's `part` and `id`.

Nothing is sent without you. You sign in as yourself, and you are credited as for any other contribution.

## What is checked
- **By a script**, on every pull request that touches this folder. You can run the same one: `node scripts/check-repairs.ts <your file>`. It reads the file, causes the fault in a temporary folder, sees that the repair asks first, runs it, and looks with ZenArch's own check. Then it makes that check fail and sees the rollback.
- **By a person**, who reads it and decides. No machine merges a repair alone.

## What is refused
- A step that is not in ZenArch's own list, a level above 2, or a step that always asks.
- Anything outside ZenArch's own folder, and the documents of the policy.
- Free text with a digit, a link, a path, an address or something that looks like a key.
- A fault that the script cannot cause yet. Add its cause to `scripts/check-repairs.ts` first, in its own pull request.

The fields and the reasons are in [the design](https://github.com/REZGUI-FOUNDATION/ZenArch/blob/main/docs/design/P6-091-shared-learning.md).
