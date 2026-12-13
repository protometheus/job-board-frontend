# Token audit log

Evidence behind the **Token efficiency** rules in `CLAUDE.md`. The rules stay terse; the measurements and stories live here. The `token-audit` agent appends new entries (newest last).

## First audit (2026-12-04)

- 640 turns averaging about 720k context: roughly 457M cache-read tokens against 1.4M output. Every turn re-reads the whole context (rule 1).
- The README was read 6 times and CLAUDE.md 3 times in one session (rule 4).
- The status page was built in the web app, then moved to the backend: a whole PR thrown away (rule 3).
- PRs #9 and #10 each ran the full suite twice (rule 6).

## Batched-boards audit (2026-12-04)

- 161 turns at about 274k context, about 44M cache-read tokens; several turns lost to probe retries (bash 3.2, python 3.6 quirks) and a failed Write of an unread file (rule 10).

## Ten-PR session audit (2026-12-04)

- Backend #21-#25 and web #34-#38 in one session: 322 turns, context growing from about 140k to 325k per turn with no compaction, 67.5M cache-read tokens. A fresh session per feature would have saved about 25M (rule 2).
- The main session ran tests about 19 times (rule 6).
- PR #22 needed a second live run because `cd dir && cmd &` backgrounds a subshell, so `$!` was the wrong pid (rule 11).
- Two user-reported bugs were stale services: a backend built before the filter PRs, and a web server started before web PR #35 added its proxy routes (rule 11).

## Web #40-#46 series audit (2026-12-09)

- Coordinator plus one subagent per PR: 55 turns and 3.5M cache-read tokens per PR on average (rule 12).
- All seven agents ran `cat CLAUDE.md`: about 4.5k tokens each, then carried on every later turn (rule 4).
- Web #42 and #44 failed the final full run on a missing script in a test sandbox; fixing it and rerunning the full suite once more was expected (rule 6).

## Web #48-#54 coordinator audit (2026-12-09)

- The coordinator ran 156 turns at about 164k average context (peak 225k), 25.3M cache-read tokens, more than any subagent (1.8-9.8M), mostly on small docs, script and UI PRs done inline. A fresh subagent costs about 2M per PR (rule 2).
- Agents still read `sed -n 1,125p CLAUDE.md` (4-7k tokens); one read it in both repos (rule 4).
- The be33+web53 agent doing both repos took 98 turns at about 99k context (9.5M cache-read) and read both CLAUDE.md files; two agents would have started lean and run in parallel (rule 12).
- Each extra PR costs a fixed ship/review/CI/merge loop of about 15 turns (rule 12).

## Subagent CLAUDE.md audit (2026-12-09)

- Claude Code already loads the project CLAUDE.md into subagents, so any read of it doubles it in context. Rule 4 and rule 12 now forbid reading it, and the `guard-reads.sh` PreToolUse hook blocks `cat` of CLAUDE.md/README.md and multi-file `cat`.
- `npm test` switched to the dot reporter to cut passing-test output; CI uses `npm run test:verbose` because `scripts/ci/summarize-tests.js` parses spec output.

## Site-polish series audit (2026-12-13): new baseline

- Four parallel isolated subagents (one per PR) plus one `pr-shipper` each: frontend #67-#70, merged in one session. Measured in two of the subagents and the coordinator.
- **Current baseline for a PR (rule 12): about 11 turns and 380-400k cache-read tokens per implementing subagent at about 40k average context.** This replaces the earlier 55 turns and 3.5M per PR.
- Coordinator for all four PRs: 29 turns, 1.34M cache-read tokens, peak context 64k, no compaction, no file read twice, largest tool result about 1.5k tokens.
- What produced it: one lean subagent per PR in its own worktree, no CLAUDE.md reads (rules 4, 12), the full suite run once at the end (rule 6), and shipping handed to `pr-shipper`.
- No new rule: the existing rules 2, 4, 6 and 12 are working. Compare future audits against this baseline.

## Cloud Run deploy audit, web #61 (2026-12-13)

- Session: 112 turns, 82k average context (peak 111k), 8.8M cache-read, 102k output, no full test runs, 0 compactions.
- gcloud failed on system Python 3.6 and needed brew python@3.12 via `CLOUDSDK_PYTHON`; a `--format` filter crashed; bash 3.2 refused a complex command so a scratchpad script was needed (rule 10).
- Plan-mode exploration re-read backend and proxy/config files (largest results about 2.6k tokens; no single large lever). Existing rule 4 covers it.
