# Emergency stop

Board decision: [P2-decisions.md](design/P2-decisions.md), section 2.

While ZenArch is stopped, every pending request is denied and every new action is denied in both modes, with the reason "The human stopped everything". It never closes a session and never kills an agent tool: a command that already started goes on.

The state is `<home>/control/halt.json`, so the hooks see it with no server; a damaged file reads as stopped. Anyone may stop; only you resume, and after a resume godmode stays off until you turn it on again. Routes: `POST /api/halt` and `POST /api/resume` (with `confirm: true`); a shell call to resume is deny case D3.

A paired phone may stop (`POST /api/halt` on the phone listener, audited as `human:phone:<id>`). It may not resume: `/api/resume` is not on the phone's list, and its screen says "Resume on the PC".

Audit actions: `halt.on`, `halt.off` and `halt.refused`.

Command line (P2-052): `zenarch halt` writes the same file with no server and denies every pending request at once. `zenarch resume` is always refused there and audited as `halt.refused`: the command line cannot prove who typed it (as for `zenarch task`, board answer Q6), so the human resumes with the Resume button in the cockpit.
