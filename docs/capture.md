# Capture and the bot profile

Two small things from phase 6 (milestone M6-D): keeping something you see on the move, and one profile format for every bot. Designs: [P6-061 capture](design/P6-061-capture.md) and [P6-060 bot profile](design/P6-060-bot-profile.md).

## Capture
A capture is a photo, a screenshot, a voice note or a link that you keep in one step. ZenArch keeps what it was given. It never opens the link, never turns the voice note into text, never reads text in an image, and sends nothing anywhere. No model is involved.

| Kind | Accepted | Checked by | Limit |
|---|---|---|---|
| `photo`, `screenshot` | PNG, JPEG, WebP, HEIC | the first bytes, not the name | 10 MiB |
| `voice` | Ogg, MP4 audio, WAV, MP3 | the first bytes | 20 MiB |
| `link` | one `http` or `https` address and an optional note | the address is parsed | 2000 characters, 4 KiB with the note |

- **Where:** `<home>/captures/<id>/`, owner-only: the file and a small `<id>.json` with the kind, size, time, label, project and source (`pc`, or `phone:<id>`). Captures are in the backup like the rest of the data home.
- **Label:** S2 (private). A link or note that holds a secret is S3 and the note is hidden. A capture goes to an agent only when you hand it on, through the send gate.
- **Routes:** `POST /api/captures` (a file as the raw body with `kind` and `name` in the query, or a link as JSON `{ url, note? }`), `GET /api/captures` (the list, with a suggestion for each unsorted one), `GET /api/captures/<id>` (the file, for the cockpit). A paired phone may add and sort captures.
- **HEIC:** the photo format of some phones is kept as it came, and offered as a file with no picture, because not every browser shows it.
- **Audit:** `capture.add` and `capture.sort` hold the id, kind, size and project, never a link, a note or a file name.

### From the phone
Below 640 px the top bar has a + button, "Keep something": take a photo, choose an image, choose a voice note, or type a link with a note. It is kept at once; then ZenArch asks for the project. The suggestion is already chosen, the projects of your sessions are next to it, and "Another project" takes a name. Nothing is put in a project before you press the button. A voice note is a file from the phone's own recorder: ZenArch does not record. A paired phone reads project folder names, never a full path.

### Kept things, the list
**Kept things** (from the inbox, and from More on a phone) shows every capture, newest first, 20 at a time: its kind, its age, its project or "no project", and a small picture for PNG, JPEG and WebP. **Choose a project** or **Change project** sorts it at any time, and **Take it out of the project** undoes that.

Opening is safe by kind: a picture opens in a new tab; a voice note or a HEIC photo is saved as a file, never played or run by ZenArch; a link opens in a new tab without telling the site where you came from. A link that holds a secret is shown with the secret hidden and cannot be opened. The address is `#captures`.

### Sorting into a project
A new capture has no project and shows in the inbox as unread. You pick the project; ZenArch only suggests one, in this order, first match wins:
1. A rule for the link's host name (`capture-rules.json`, set by you: `{ domain, project }`).
2. The newest folder you opened from ZenArch.
3. Nothing.

Your pick always wins over the suggestion, and you may move a capture again or take it out of its project. Only the human (the PC or a paired phone) sorts or edits the rules; rules are changed from the PC only. Each change is audited (`capture.sort`, `capture.rule.add`, `capture.rule.remove`). The test of the whole path is `test/capture-project.test.ts`.

## The bot profile, format 1
A bot is anything that acts for you through a channel: a chat plugin, an agent company, a script that posts webhooks. Each has one small profile that you write, so there is one list and one set of limits.

```json
{
  "profile": 1,
  "id": "release-notes",
  "name": "Release notes bot",
  "channel": "channel:telegram",
  "owner": "human",
  "capabilities": ["read", "send-message"],
  "autonomy": "ask",
  "ceiling": "L2"
}
```

| Field | Rule |
|---|---|
| `profile` | The format version. This ZenArch reads version 1 and refuses a higher one. |
| `id` | 1 to 40 lower-case letters, digits or hyphens, starting with a letter; unique. Its register id is `bot:<id>`. |
| `name` | 1 to 80 characters. |
| `channel` | `none`, `channel:<plugin>` or `hook:<id>`. |
| `owner` | `human`, or the register id of the agent that runs it. |
| `capabilities` | Action kinds from the autonomy list (see [autonomy.md](autonomy.md)), each once. A kind not listed is refused whatever the rules say. |
| `autonomy` | `ask` (every action asks) or `rules` (the autonomy rules for the agent `bot:<id>` decide). |
| `ceiling` | `L0`, `L1` or `L2`. An action above it is refused, not asked. L3 and L4 are never a bot's ceiling. |

- A profile with an unknown field, a bad value or a higher version is refused whole, with the first problem in plain words.
- Profiles are kept in `control/bots.json` (at most 200). Add, change and remove are the human's only, each audited (`bot.add`, `bot.change`, `bot.remove`, `bot.refused`). Routes: `/api/bots`, `/api/bots/change`, `/api/bots/remove`.
- Bots show in the Agents tab next to sessions and company agents. The ceiling is checked before the policy engine and can only refuse, never allow ([policy.md](policy.md)).
