# P6-138: from a fresh home to a first reply (trial protocol)

Task P6-138 has two halves.
- **Automatic half, done:** [test/fresh-first-reply.test.ts](../../test/fresh-first-reply.test.ts). A fake gateway, an empty home, detect, connect, one chat message.
- **Human half, not done:** one new person, timed, without help. This page is the protocol. Design: [P6-125-connect-first.md](P6-125-connect-first.md).

The test shows the code path works. Only a person can show the screen makes sense.

## Who
- One person who never saw ZenArch.
- Gen Z (about 18 to 28). Not technical: no terminal habit, does not know what a gateway or a port is.
- Not a developer of ZenArch, not a friend who heard the plan. Do not explain anything before the trial.
- One person is a first trial. Three would be better [TO VERIFY with the board].

## Setup
- A PC that never ran ZenArch: fresh install of the released version, empty `ZENARCH_HOME`. Write down the version.
- One local gateway already running, with a model downloaded: Ollama (the simplest) or LM Studio. No key needed. Write down which one and which model.
- A second run later with a gateway that asks for a key, if the first run passes [TO VERIFY with the board].
- Browser open on the PC, ZenArch started, the page address given on a paper. The observer does not click.
- The observer has a stopwatch and this page. Screen recording is allowed only with the person's yes.

## What the person is told
Only this: "This program lets you talk to an assistant that runs on your own PC. Try to get one answer from it. Speak aloud what you think. I will not help."

## What is timed
- **Start:** the person opens the page.
- **Stop:** the first reply of the assistant to a question the person wrote (not the greeting).
- Also note the time of the greeting (the model's first message).
- Stop the trial at 10 minutes. That is a fail, and the observer writes where the person was.

## What the observer writes
Do not help. Do not hint. Write each of these with the time:
- **Hesitation:** more than 5 seconds without a click or a key. Write what was on screen.
- **Question:** every question the person asks aloud or to the observer. Write the words.
- **Error code:** every code or error text seen on the screen (for example `needs-key`, `unreachable`, `no-model`). Write what the person understood from it.
- **Wrong click:** a click that went to the wrong place.
- **Help given:** if the observer had to speak, the trial is marked "helped" and the time is not valid.
- At the end, ask three things: what was unclear, what would you change, would you use it again.

## Pass mark [TO VERIFY with the board]
Proposal:
- First reply within **3 minutes**, no help.
- No more than **2 hesitations** over 5 seconds.
- No error code that the person could not act on.
- The person can say, in their own words, where the assistant runs (on this PC).

A fail is not bad news: each hesitation becomes a task for the connect screen.

## Results
Fill one row per trial.

| Trial | Date | Version | Gateway | Person (age, role) | Greeting at | First reply at | Hesitations | Questions | Error codes seen | Helped | Pass |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] | [TO COMPLETE] |

Notes and tasks that came out of it: [TO COMPLETE]

## After the trial
- Put the filled table and the observer's notes in a pull request, with no name of the person (age and role are enough).
- Open one task per problem in the phase file of the screen it touches.
- Only then mark the human half of P6-138 done. The row stays `ready` until then, because the board has no half-done status.
