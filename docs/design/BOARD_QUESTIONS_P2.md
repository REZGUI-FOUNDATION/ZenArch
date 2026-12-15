# Board questions from the phase 2 policy run

The unattended cloud run of 15/12/2026 (policy engine and emergency stop) writes here every choice that is the board's. Each question has lettered options, a recommendation and a line for your answer. The run goes on with the parts that do not depend on it. Run log: [RUN_LOG_P2_POLICY.md](RUN_LOG_P2_POLICY.md).

## Q1. How the decision hook knows an answer came from the server (P2-118, #331)
Design: [P2-118](P2-118-answer-proof.md). Asked by the run `policy-2`. An agent runs as the same user, so no option makes a forged answer impossible; the options differ in how many steps a forgery needs and what the policy hook can see.
- **A. HMAC with a key the server makes at each start, plus a D2 deny on reading the key and the token.** (Recommended: two separate actions for a forgery, each one refused when the policy hook sees it; the hook stays on files.)
- B. Keep any valid answer file.
- C. Check the audit chain for the answer.
- D. Answer over loopback instead of a file.

Your answer: **A. HMAC with a key made at each start, plus the D2 deny on the key and the token.** (board 15/12/2026, by its standing answer)
