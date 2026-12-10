---
name: run-tests
description: Run this project's test suite (all tests, or a file/pattern) on Node 24, then evaluate the results — summarize pass/fail, diagnose each failure, and flag changed source files that have no test changes. Optionally smoke-test the running app with --live. Invoke ONLY when the user runs /run-tests or asks for a test run, or when a change meets the "large change" rule in CLAUDE.md (Testing defaults). Never after small edits.
argument-hint: "[test file or glob] [--live]"
---

# Run tests and evaluate

Run the tests, then **evaluate** them: say what passed, explain anything that failed, and point out gaps. Don't edit code or tests while doing this; propose fixes and let the user decide.

## Arguments

`$ARGUMENTS` may contain:
- **a test file or glob** (e.g. `test/relevance.test.js`, `test/boards*.test.js`): run only those. Without one, run the whole suite.
- **`--live`**: also smoke-test the running app (step 5).

## 1. Use the right Node

The project is **Node 24 only** (`.nvmrc`). Load nvm and select the version before every run:

```bash
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" >/dev/null && nvm use >/dev/null && node --version
```

If `node --version` isn't `v24.x`, stop and tell the user to run `nvm install`. Don't run the tests on another version: `src/nodeVersion.js` would reject it anyway.

If `node_modules` is missing, run `npm ci --no-fund` first.

## 2. Run the tests

Use the spec reporter here (`npm test` is the quiet dot reporter, which the summary script can't count). Save the output to a file in the session's scratchpad directory so you can summarize it.

- **Whole suite:** `NO_COLOR=1 npm run test:verbose > <scratchpad>/test-output.txt 2>&1; echo "exit=$?"`
- **Subset:** `NO_COLOR=1 node --test --test-reporter=spec <files…> > <scratchpad>/test-output.txt 2>&1; echo "exit=$?"`

Then build the summary table with the same script CI uses:

```bash
node scripts/ci/summarize-tests.js <scratchpad>/test-output.txt <exit-code> "Node $(node --version)"
```

The tests are hermetic: no network, no real data files. They take a few seconds. If a test hangs or needs the network, treat that as a bug in the test and report it.

## 3. Evaluate failures

For each failing test, read the failure block (the `✖` lines and the AssertionError's expected/actual values) in the output file. Then read the test and the source it exercises. For each failure, report:

- **What failed:** test name, file, expected vs. actual, in one line.
- **Likely cause:**
  - *code regression*: the source changed and broke the behavior,
  - *outdated test*: behavior changed on purpose and the test wasn't updated,
  - *fixture problem*: the test data doesn't match how real data looks, e.g. `searchText` missing its tags,
  - *environment*: wrong Node version, missing `node_modules`.
- **Proposed fix:** what to change and where (`file:line`). Don't apply it unless the user asks.

If many tests fail with the same error, report it once as the shared cause.

## 4. Check for coverage gaps

CLAUDE.md requires a test for new behavior. Compare the working tree and the current branch against `main`:

```bash
git fetch -q origin main
git diff --name-only origin/main...HEAD; git diff --name-only; git ls-files --others --exclude-standard
```

List any changed or new files under `src/` or `public/js/` with no matching test change under `test/`. Mention which behavior looks untested. Frontend files in `public/` have no unit tests, so suggest a manual or `--live` check for them instead.

## 5. Live smoke test (only with `--live`)

Only when `--live` is given. This goes through the proxy to the Go backend, which contacts the public job boards, so keep it to the checks below.

1. Check both services are running:
   - `curl -sf http://127.0.0.1:3000/healthz` (this app),
   - `curl -sf http://127.0.0.1:8080/healthz` (`job-board-backend`).

   If either isn't running, ask the user before starting it: `nvm use && npm start` here, and `go run ./cmd/jobboard` in the backend repo, both in the background.
2. Through the proxy (port 3000), call `GET /api/boards`: note how many boards there are (expect 15).
3. Run one search across all boards: `GET /api/boards/search?q=software%20engineer&sources=<all ids>`. Check that:
   - every job's URL is `https:`,
   - every `workplaceType` is Remote or Hybrid,
   - the response has the fields the frontend uses (`jobs`, `total`, `pages`, `nearMaxCount`, `sources`).

   The US and tech policies are the backend's; its own tests and `--live` check cover them.
4. Check the guard: `POST /api/cache/clear` with a foreign `Origin` gets 403 and never reaches the backend.
5. Report the job count, each board's count or error, and any job that breaks a check, with its title.


## 6. Report

Keep the report short:

1. The summary table from step 2, or "N/N passed" for a clean run.
2. Each failure: what failed, likely cause and proposed fix (step 3).
3. Coverage gaps (step 4), or "none".
4. Live results (step 5), if run.
5. **Verdict:** ready to commit, or what needs attention first.
