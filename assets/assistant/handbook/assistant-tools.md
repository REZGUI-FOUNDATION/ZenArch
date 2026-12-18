# The assistant's tools (أدوات المساعد)
<!-- Made by scripts/handbook.mjs from src/server/assistant-toolset.ts. Do not edit by hand: change the code and run `node scripts/handbook.mjs`. -->

These are the tools the assistant may call. All only read, except zenarch_suggest, which shows one button that the person presses.

## zenarch_situation_report
The ZenArch situation report: sessions, what needs a human, agent companies and quota. Read only.
Arguments: format.

## zenarch_needs_you
Sessions that wait for a human decision and agent companies with pending approvals. Read only.
It takes no arguments.

## zenarch_pending_decisions
Permission requests that wait for a human answer in ZenArch, oldest first, with their age in seconds. The tool input was redacted by the hook. Read only: it never answers.
It takes no arguments.

## zenarch_recent_activity
The most recent activity items, newest first. Read only.
Arguments: limit.

## zenarch_agents
Every agent ZenArch can see (interactive sessions and agent-company agents), with its heartbeat (live, quiet, unknown, probably-closed or gone: unknown when no end signal came and it went quiet, probably-closed after 3 hours with no signal and no end signal, gone only after an end signal; from its last signal) and the number of ready tasks in its queue. Read only.
It takes no arguments.

## zenarch_open_problems
The problems ZenArch has open now, newest first: code, level, one plain sentence, what ZenArch does about it, how many times and when. Codes and counts only: no message, path or key. Read only.
It takes no arguments.

## zenarch_help
Look in the ZenArch handbook. Give a topic or the person's question in their own words; returns the best 1 to 3 passages with their page. Call it first whenever you are not sure how something in ZenArch works. Never guess and never search the web for ZenArch.
Arguments: topic.

## zenarch_health
The state of each part of ZenArch now (works, weak, broken), and any repair that waits. Read only.
It takes no arguments.

## zenarch_settings
The assistant's own settings: gateway, model (or automatic), language place, guardian, godmode, updates. Never a key. Read only.
It takes no arguments.

## zenarch_suggest
Offer the person ONE button. Nothing runs until they press it. Call it at most once per reply, then say in one short sentence what the button does.
Arguments: action.
Buttons it may offer: open-health, open-settings, open-tasks, open-decisions, open-sessions, run-check, repair, restart, connect-claude.
