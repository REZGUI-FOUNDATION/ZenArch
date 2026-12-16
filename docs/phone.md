# The phone

The cockpit on your phone is the same web page, opened over your own private network. There is no app to install from a store, no account and no server of ours in between. It is **off by default**. Designs: [P6-001 phone access](design/P6-001-phone-access.md) and [P6-002 web app and push](design/P6-002-web-app-push.md) (milestone M6-A).

## How the phone reaches the cockpit

- The cockpit on your PC listens on `127.0.0.1` only, and that does not change.
- When you turn phone access on, ZenArch opens a **second door** on one address of your PC that you pick, port 3701. Only a private address that your PC has now is accepted: your home network, or the address a private mesh network gave your PC. A public address, `0.0.0.0` and loopback are refused.
- The phone must be on that same private network. ZenArch opens no port on your router and uses no tunnel.
- If the address is gone when ZenArch starts, the second door stays closed. Settings says so.

### Pair a phone
1. On the PC: Settings, **Phone**. Pick the address and press **Turn on**.
2. Press **Pair a phone**. An 8-digit code shows. It works once and ends after 5 minutes; five wrong codes end it.
3. On the phone: open the address shown, ending in `/pair`. Type the code and a name for the phone.
4. The page opens on **Needs you**. The phone stays signed in for 30 days, or until you revoke it.

Up to 10 phones can be paired. ZenArch keeps only a hash of each phone's sign-in, never the sign-in itself.

## What a paired phone can do

| It can | It cannot |
|---|---|
| read the report, the waiting requests, your steps and the inbox, live | read the chats, the tasks, the audit log or the policy |
| allow or deny a request, once | make a remembered approval ("Always allow here") |
| answer a step that waits for you | start a chat, or change autonomy, the policy or any connection |
| turn its own notifications on or off | change anything for another phone |
| mark an inbox item read or unread | turn phone access on, or pair or revoke a phone |
| keep a photo, an image, a voice note or a link ([capture.md](capture.md)), see what you kept, and pick its project | change the capture rules |
| press **Stop** ([halt.md](halt.md)) | resume after a stop: that is done on the PC |

Every answer passes the same checks as one from the PC. The audit log names the phone: `phone:<id>` ([audit.md](audit.md)). The screens are described in [ui.md](ui.md), "The phone layout".

## What leaves the PC

- **To your phone, over your private network:** what the screens above show. That includes the text of a waiting request (for example a command or a file path), the session's folder for that request, project names, your steps and the titles in the inbox. The report itself leaves out full folder paths.
- **To anyone else: nothing, unless you turn on notifications** (next point). Phone access sends none of this to a server. A chat channel such as Telegram is a separate part with its own switch, off by default; this guide does not cover it.
- **With notifications on:** your PC sends an empty message to the push service of your phone's browser maker each time more things wait for you, at most once a minute. It holds no text and no number. That service does learn that your PC sent something to this phone, and when. The phone then shows "ZenArch needs you" and asks your PC for the count, over your private network; away from that network it shows the words without the count.
- **Your browser keeps** the page's own files (and, with HTTPS, a copy of them for opening without a network). ZenArch never stores your data in that copy.
- Without HTTPS this door is **not encrypted**. On a shared network, others could read what your phone shows. A private mesh network that encrypts its traffic protects the path; a plain Wi-Fi network does so only as far as its own password does.

Notifications are off until you turn them on, on the phone itself: More, Settings, **Notifications on this phone**. They need HTTPS and are set for each phone. The design is [P6-002](design/P6-002-web-app-push.md).

## What needs HTTPS

A browser gives some features only to a "secure context": an `https://` page, or a page from the device itself (`localhost`, `127.0.0.1`). A page from `http://` and a private address is not one ([MDN, secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts), [MDN, the features](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts/features_restricted_to_secure_contexts), both read 16/12/2026).

| Works without HTTPS | Needs HTTPS |
|---|---|
| the whole page: answering, steps, inbox, captures, Stop | the service worker: opening the page's shell without a network |
| the live update while the page is open | notifications on this phone |
| keeping the page as a bookmark on the home screen | installing it as an app, on browsers that ask for HTTPS `[TO VERIFY]` per browser |

ZenArch makes no certificate. You bring one your phone already trusts, for example one your private network issues for your PC's name. ZenArch keeps the two file paths, never the files.

1. On the PC: Settings, **Phone**, **HTTPS certificate**. Write the full paths of the certificate and of its key (PEM files, the key without a password).
2. Press **Check and save**. ZenArch reads both files to see that they belong together, keeps only their paths, and never shows what is in them. The change is in the audit log as `phone.settings`.
3. With phone access on, the door opens again at once, and Settings says "This door uses HTTPS."
4. Open the `https://` address on the phone. Settings shows it when you pair.

**Stop using them** clears the two paths; the files stay where they are. If a file is moved later, the door does not open and Settings says so.

The address in the browser is still the IP address you picked: the second door answers to that address only, so the certificate must cover it. A certificate for a name alone makes the browser warn.

## Revoke a phone

- **On the PC:** Settings, **Phone**, the phone's name, **Revoke**, then **Revoke now**. From then on every request from it is refused, and its open page stops getting updates within 25 seconds. Its notifications end too. The other phones stay paired.
- **All at once:** press **Turn off**. The second door closes for every phone. They stay in the list, and work again when you turn it on.
- **Lost phone:** revoke it. Until then, whoever holds it unlocked can answer as you. Afterwards, look for `phone:<id>` in the audit log to see what it answered.

## When it does not open

- **"This phone is not paired":** it was never paired, was revoked, or its 30 days are over. Pair it again.
- **Nothing loads:** the phone is on another network, the PC sleeps, its address changed (pick the new one in Settings), or the PC's firewall blocks the port.
- **"Link lost":** the page tries again by itself after a few seconds. A phone may make 60 data requests a minute, and keep 3 pages live at once: a fourth pauses the oldest until you look at it again.

## Not checked yet

The pages were tried in a desktop browser at phone size, paired through the second door. A check on real phones is task P6-010: pairing, the on-screen keyboard, the camera and the file picker, a real notification, and which phone browsers install the page.
