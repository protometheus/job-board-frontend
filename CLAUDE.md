# CLAUDE.md

Guidance for Claude (and humans) working in this repository.

## What this project is

A **local-only** personal job search web app. Its **Job Boards** page (`/`) searches public job boards (selectable in a dropdown checklist) and shows **only US-eligible, remote-friendly tech** jobs that have descriptions. There is no total cap: 25 show at first, and **Load more** asks the backend for the next page, which it reads from the boards in batches.

This repo is the **web app**: the static frontend plus a small Express server that serves it and **proxies the Job Boards API** to the Go backend in the **`job-board-backend`** repo, which runs on `127.0.0.1:8080`.

**All job search logic lives in the backend:** the board providers, the US / remote / tech filters, relevance, reposts, caching and pagination. Don't re-implement any of it here. Change it in `job-board-backend`, following that repo's CLAUDE.md.

Layout:

- `src/` — Express server
  - `app.js` — security headers (Helmet CSP), the local-only guard, static files, and the proxy
  - `backendProxy.js` — forwards an **allowlist** of API routes to the backend
  - `localOnly.js` — Host/Origin guard
  - `config.js` — the only place that reads environment variables (`BACKEND_URL` must be on loopback)
- `public/` — static frontend: `index.html` (Job Boards, wider than the other pages via `body.jobs-page`), `resume.html` (Resume: the drop zone first, a compact Replace / Delete bar once a resume is loaded, then the scoreboard nav and the cards; the optional Target job lives in the Fit card) and `about.html`, plus `js/common.js` (shared rendering, incl. the match ring), `js/resultsView.js` (the job list and detail panel; a card's submeta is a list of parts, e.g. the salary chip; the detail pins its title and actions, with Apply as the one primary button, above a one-line facts summary and the match rows), `js/detailSheet.js` (below the 860px breakpoint the detail is a full-screen sheet with **← Back to jobs**; Back or Escape closes it and refocuses the card, and the page behind is inert and doesn't scroll; it opens only when a job is opened while narrow, and widening the window ends it), `js/boards.js`, `js/jobCards.js` (what each card and detail show, incl. **Tailor resume to this job**), `js/filters.js` (**More filters** and their chips), `js/dropdowns.js` (every dropdown, incl. the **?** match legend next to Sort (and beside the Resume page heading, plus one explaining skill editing), and the **Keyboard shortcuts** popover, closes on an outside click or Escape), `js/titleAutocomplete.js` (job-title suggestions from `GET /api/titles` as an ARIA combobox; **any new job-title input opts in with just `data-autocomplete="job-title"`**: inputs on the page are wired on load and ones added later by a MutationObserver, or call `TitleAutocomplete.attach(input)`; it wraps the input in `span.title-ac`, so a flex row sizes that wrapper, as `.search-row > .title-ac` does; picking fires `input`/`change` and never submits), `js/statusLine.js` (the one status line: resume upload messages, search status and its one-click fixes, with the **↻** Refresh icon beside it), `js/keyboard.js` (j/k/s/a/h, / and ? shortcuts, and Escape for the narrow-screen sheet), `js/skillGaps.js` (skills the loaded jobs want that the resume lacks, collapsed to a one-line count), `js/boardPicker.js` (the boards dropdown), `js/searchState.js` (the search in the URL; with no `q` in it, the Resume page's target job from `JobUI.targetJob` in `common.js`, kept in sessionStorage for the session), `js/tracker.js` (Saved / Applied / Hidden, opened and seen jobs, in `localStorage`; job postings only, never resume content), `js/jobTracking.js` (its grouped Save / Applied / Hide toggles, badges, and the All / Saved / Applied / Hidden view tabs with counts above the job list), `js/highlight.js` (resume skills marked in a description: have, gap, partly covered by a substitute), `js/match.js` (the match ring's short tooltip and the detail panel's full breakdown: required / nice-to-have skills, substitutes, level, years; every field past `missing` is optional), `js/resumeUpload.js` (the one-click **Upload resume** button on both pages; on Job Boards it sits in the header, right of the tabs), `js/resume.js`, `js/resumeNav.js` (the sticky scoreboard nav with each card's result, Print, and opening collapsed `details.print-open` parts while printing), `js/skillEditor.js` (removing and adding resume skills; weak "familiar with" skills get a dashed chip), `js/resumeTarget.js` (the Fit card's "Add a target job" box, or the role with **Change**; works before upload too), `js/roleFit.js` (the fit for the optional **Target job**; advice and ATS checks use `JobUI.statusLabel`, a colored dot plus a word) and `js/atsReport.js` (the Resume tab's ATS report, passing checks folded, and "What an ATS sees", parsed text folded; the parsed text is shown only from the upload response and never stored)
- `test/` — `node:test` tests. `app.test.js` runs against a fake backend, with no network.

Commands: `npm start` and `npm run dev` (the backend must be running too; see README), and `npm test`. **Node 24 only.** `.nvmrc` is the single source of truth. It's enforced by `engines` ("24.x") with `engine-strict` in `.npmrc`, by a startup check in `src/nodeVersion.js` (run from `config.js`), and by CI, which reads `.nvmrc`. To change the version, update all four together; don't add support for other majors.

## Testing defaults

These are the user's settings for this project. Change them only when the user asks.

- **Run tests automatically after changes: no.** Don't run the test suite after each edit, before committing, or before opening a PR. Run tests only when:
  - the user invokes `/run-tests` (`.claude/skills/run-tests/`),
  - the user explicitly asks for a test run, or
  - a change is **large** (next rule).
- **Large changes: invoke the `run-tests` skill once, when the change is finished.** Run it after the last edit and before reporting the work as done, committing or opening a PR. Never run it after each edit along the way. Measure the whole change, working tree plus branch versus GitHub's `main` (`git fetch -q origin main`, then `git diff --numstat origin/main...HEAD` and `git diff --numstat`). A change is large if **any** of these is true:
  1. it changes **3 or more source files** (`src/`, `public/js/`), counting new and deleted files;
  2. it adds or changes **150 or more lines** in source files, excluding `test/`, docs and CSS;
  3. it touches a **core module**: `src/app.js`, `src/backendProxy.js`, `src/localOnly.js` or `src/config.js`;
  4. it changes `package.json` / `package-lock.json`, `.nvmrc`, `.npmrc` or `.github/workflows/`;
  5. it **moves or renames** source files (a refactor).

  Everything else counts as small and gets no test run: docs-only edits, CSS or copy tweaks, or a fix of about 30 lines or fewer in one non-core file.
  - Pass `--live` too when the change touches the proxy or the frontend's API calls and both services are already running. Don't start them just for this.
  - In the report, say which rule triggered the run, e.g. "Ran tests: large change (rule 3, `backendProxy.js`)".
- **Still write tests.** New behavior gets a test (rule 8 below), even when the tests aren't run.
- **CI still runs the suite on every PR and merge.** Report CI results when you open or merge a PR.

## Shipping changes

**Standing instruction from the user:** when the user requests a change that needs no further input from them, get it merged with the **`pr-shipper`** agent (`.claude/agents/pr-shipper.md`), running in the background.

1. Make the edits on a new branch from `origin/main` (`feat/…`, `fix/…`, `docs/…`), then commit them with the attribution line.
2. Switch the checkout back to `git checkout -q main`, so the running app and the next change both start from `main`.
3. Start `pr-shipper` in the background. Give it the repo, the branch, a short summary of the request, and any PR it must wait for. It runs every remaining step: tests if the change is large, the review and its must-fix findings, the PR, CI, and the merge.
4. Start the other agents yourself, since `pr-shipper` can't:
   - `contract-sync` if the API contract changed,
   - `token-audit` once a large change's PR is open.
5. Tell the user in a line what's shipping. Report the PR and the merge when the agent finishes.

- **Ask first instead of shipping** when the change needs the user's input: an unclear choice, deleting data, a new dependency, or anything outward-facing beyond these repos.
- **One branch and one `pr-shipper` per repo.** A change that spans both repos names its depends-on PR, and the side that adds merges first.

## Reviews

- **Invoke the `review-pr` skill (`.claude/skills/review-pr/`) on every change, once it's finished.** Run it after the last edit and before committing, opening a PR, or reporting the work as done. Any size of change counts. For a docs-only change the review is quick, but it still runs.
- **Order:** finish the edits → `run-tests` if the change is large → `review-pr` → commit / PR → merge. If the review fixes must-fix issues, they're part of the same change. Re-apply the large-change rule to the result. For requested changes, `pr-shipper` runs every step after the edits (see **Shipping changes**).
- **Every PR is also reviewed in CI.** `.github/workflows/claude-review.yml` runs `review-pr` when a PR is opened, reopened or marked ready for review (or by hand from the Actions tab), in report-only mode: it posts the summary comment and the inline highlights, and never edits, pushes, approves or merges. It needs the repo secret `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`); without it the job skips with a notice.
- **If a PR already exists,** the review is posted on it as one comment (marker `<!-- claude-review -->`), which later reviews update in place.
- **The review itself never merges.** Merging happens through `pr-shipper` for changes the user requested (a standing instruction), or when the user asks.
- **The user can review any PR on demand** with `/review-pr <number>`.

## Cross-repo changes

When a finished change here alters the API contract with `job-board-backend`, start the **`contract-sync`** agent (`.claude/agents/contract-sync.md`) **in the background**. That covers a route, method, parameter, request body, response field, status code or error shape.

- Give it the source repo, the branch or PR number, and what changed.
- It makes the matching change in `job-board-backend` in its own worktree, tests and reviews it under that repo's rules, and opens the PR.
- It merges the PR once CI passes, the review has no must-fix findings, and the merge order allows it. The side that adds merges first.
- It never merges the source PR unless the user asked for that.
- Changes that don't touch the contract need no agent.

## Architecture rules

1. **This repo is the frontend and a thin proxy.** The Express server serves `public/`, applies the security headers and the local-only guard, and forwards API calls. It holds no job data and no business rules, and it never calls a job board itself.
2. **Job search changes go to `job-board-backend`.** That covers new boards, filters, ranking, caching, pagination and response fields. Add the backend change first, then adjust the frontend if the API contract changed. Keep the two repos' API contract in sync (see the backend README's API table).
3. **The proxy forwards an allowlist only.** `ROUTES` in `src/backendProxy.js` lists every forwarded method and path. Exposing a new backend endpoint means adding it there, with a test. Never forward a wildcard path, and never forward `Host` or cookies. The browser's `Origin` is passed through so the backend can run its own CSRF check.
4. **One backend, on this machine.** `BACKEND_URL` is validated in `config.js` to be `http(s)` on `127.0.0.1` or `localhost`. Don't relax that; the app is local-only.
5. **The frontend talks only to its own origin.** `public/js/*` calls relative `/api/...` URLs, never the backend port directly, so requests stay same-origin and no CORS is needed.
6. **Single source for config.** Read environment variables only in `src/config.js`.
7. **Small modules, small functions.** Prefer a new module over growing a file past ~200 lines. No dead code or commented-out code.
8. **Tests accompany changes.** New behavior gets a test (write it with the change). See **Testing defaults** above for when to *run* tests. Proxy tests use a fake backend (`test/app.test.js`). CI (`.github/workflows/tests.yml`) runs the suite on Node 24 (from `.nvmrc`) for every PR, including drafts, and on merges to `main`, and posts a summary comment on the PR. Tests must stay hermetic: no network beyond `127.0.0.1` test servers, and no real data files.
9. **Minimal dependencies.** Prefer the Node standard library (`fetch`, `node:test`). Justify every new package.

## Security rules

1. **No credentials.** Every job board used is public: no API keys, accounts or passwords. Don't add credential fields to `.env`, config, or code.
2. **Never commit secrets or personal data.** Resumes are personal data: tests use made-up text, and the frontend never stores or logs resume content. `.env` and `data/` (legacy local files) are gitignored and must stay that way. Check `git status` / `git diff --cached` before committing. Error handlers print `err.message` only.
3. **Bind to localhost, and block other sites.** The server listens on `127.0.0.1`; don't change the default to `0.0.0.0`. `src/localOnly.js` stays in front of every route, including the proxy, so bad requests never reach the backend:
   - **Host check:** blocks DNS rebinding.
   - **Origin check on non-GET requests:** blocks CSRF.
   - **JSON-only state-changing requests** (`POST /api/cache/clear`, `PUT`/`DELETE /api/resume`, `PUT /api/resume/target`, `PUT /api/resume/skills`); the backend enforces this too.
   - **Body limits:** 10 kB, except `PUT /api/resume` exactly (14 MB for an upload of at most 10 MB).

   Never add CORS headers, and never make a GET request change state.
4. **The proxy can't be pointed at anything but the local backend.** Targets are built from the fixed `BACKEND_URL` plus an allowlisted path. Never build the target from request data (no SSRF), and don't follow redirects. Upstream failures return a generic 502.
5. **Treat all job data as untrusted, even though the backend sanitizes it.** Render with `textContent` / `createElement` only. **Never use `innerHTML`**, `eval`, inline scripts or handlers, or render third-party HTML. External links use `target="_blank" rel="noopener"`.
6. **Keep the CSP strict.** Helmet's CSP allows only `'self'`: no inline scripts or styles, and no third-party CDNs. Don't loosen it. Fix the code instead.
7. **Generic errors to clients.** Log details server-side and return generic messages.
8. **Respect each job board's terms** (the backend enforces the TTLs). In the UI, credit each board by name and link directly to the original posting (Remotive, Remote OK and Jobicy require this). Don't use board logos.
9. **Dependencies.** Run `npm audit` when adding or updating packages.
10. **CI least privilege.** The workflow defaults to `contents: read`. Only the comment job gets `pull-requests: write`, and it skips fork PRs. Never add secrets to the workflow, and never use `pull_request_target` to run PR code. **The one exception** is `claude-review.yml`: it reads the `CLAUDE_CODE_OAUTH_TOKEN` secret, gets `pull-requests: write`, runs on `pull_request` only (never `pull_request_target`), skips fork PRs, limits Claude to read-only tools plus `gh` commenting, and pins `anthropics/claude-code-action` by commit.

## Token efficiency

Maintained by the **`token-audit`** agent (`.claude/agents/token-audit.md`). Start it in the background once a **large** change is finished and its PR is open. It measures the session with `job-board-frontend/.claude/scripts/token_usage.py` and refines these rules. These rules make work cheaper; they never skip tests, reviews or safety checks.

1. **Batch:** make independent tool calls in one response and combine shell steps into one command. Every turn re-reads the whole context: the first audit measured 640 turns averaging about 720k context, roughly 457M cache-read tokens against 1.4M output.
2. **One feature per session:** start a fresh session, or `/compact`, between unrelated features or PRs. Don't carry one session across many. Start it in the repo folder, not `~/Documents/repos`: from the parent folder the `pr-shipper`, `contract-sync` and `token-audit` agent types aren't registered. (The ten-PR session, backend #21-#25 and web #34-#38: 322 turns, context growing from about 140k to 325k per turn with no compaction, 67.5M cache-read tokens; a fresh session per feature would have saved about 25M.) Inline work by a long-lived coordinator pays its whole context every turn: the web #48-#54 session ran 156 turns at about 164k average (peak 225k), 25.3M cache-read tokens, more than any subagent (1.8-9.8M), mostly on small docs, script and UI PRs done inline. After a batch of subagents, `/compact` or start a fresh session before inline work; hand any PR of more than about 10 turns to a fresh subagent (about 2M) rather than doing it inline at 160k+ per turn.
3. **Settle ownership before building:**
   - The service's own UI, health and internals go in `job-board-backend`.
   - The job search UI and the proxy go in `job-board-frontend`.
   - If it's still unclear, ask once. (The status page was built in the web app, then moved: a whole PR thrown away.)
4. **Read once, in excerpts:** never re-read a file already in context (the first audit found the README read 6 times and CLAUDE.md 3 times), and never `cat` several files at once. Use line ranges (`sed -n 'a,bp'`) or `grep -n` anchors, then edit by line or with Edit. This binds agents too: read a skill's or agent's steps with `grep -n`/`sed -n`, not `cat a.md b.md | head -150`, and read `CLAUDE.md` by section, not `cat CLAUDE.md` (all seven agents of the web #40-#46 series did; about 4.5k tokens each, then carried every later turn). Run `grep -n '^## ' CLAUDE.md` first and `sed -n` only the Testing, Reviews and Token sections plus the one you need; the #48-#54 agents still read `sed -n 1,125p` (4-7k tokens) and one read it in both repos.
5. **Filter output:**
   - Tests: summary lines only (`| tail` or `| grep` for pass/fail counts).
   - `git diff --stat` before any full diff.
   - `| head` on anything that might be long.
6. **Run the full suite once per change**, after the last edit, not after each iteration. Quick runs of one test file or test name while writing tests are fine. When `pr-shipper` ships it, leave the run to `pr-shipper`; the main session doesn't run it too (PRs #9 and #10 each ran it twice; the ten-PR session ran tests about 19 times in the main session). If the final full run fails, fix it, rerun only the failing file or package, then the full suite once more: that second full run is expected (web #42 and #44 did this). When a change adds a `public/js` file or makes one script need another, first `grep -n "load(" test/` and add the script to the test sandboxes that load its users, so the final run doesn't fail on a missing script (web #42, #44).
7. **Verify UI with headless DOM text checks first.** Take at most one screenshot per visual change.
8. **Wait for CI with one `gh run watch` per PR; don't poll. Keep PR bodies, review comments and final reports short:** summary bullets and the test plan, without repeating details.
9. **Find, don't read:**
    - the proxy allowlist: `grep -n "path:" src/backendProxy.js`,
    - the API table: `grep -n '^| \(GET\|POST\)' README.md`,
    - a single test: `node --test test/<file>.test.js`.
10. **Probe once, with portable tools:** bash is 3.2, python3 is 3.6 and the shell's default Node is 26 (no `capture_output`, no `declare -A`; put multi-step shell logic in a scratchpad script file, not a compound one-liner; run `nvm use` before `node --test`), so use `curl -sS` plus `jq`. Probe external endpoints in one loop. Read a file before you Write it. Check the port is free (`lsof -i :PORT`) before you start a test server. (The batched-boards audit: 161 turns at about 274k context, about 44M cache-read tokens, and several turns lost to probe retries and a failed Write.)
11. **Keep the local services current:** start, stop or restart them with `npm run services:*` in `job-board-frontend`; don't hand-roll background servers (`cd dir && cmd &` backgrounds a subshell, so `$!` is the wrong pid: PR #22 needed a second live run). After merging a PR that adds routes, proxy routes or backend behavior, run `npm run services:restart` before any live check or before the user tests, and tell the user it clears the saved resume. (Two user-reported bugs in the ten-PR session were stale services: a backend built before the filter PRs and a web server started before web PR #35 added its proxy routes.)
12. **A series of changes** (coordinator plus one subagent per PR; web #40-#46 averaged 55 turns and 3.5M cache-read tokens per PR):
    - Put these in every subagent prompt so it doesn't rediscover them: read `CLAUDE.md` by section only; skills and agents can't be invoked from a subagent, so read their steps once with `grep -n`/`sed -n`; plain `git push`/`fetch` over SSH work, so don't work around them; run the suite once at the end; no screenshots unless the change is visual.
    - One subagent per repo: the be33+web53 agent doing both repos took 98 turns at about 99k context (9.5M cache-read) and read both CLAUDE.md files; two agents would have started lean and run in parallel.
    - Batch small related changes (same files or the same page) into one PR; each extra PR costs a fixed ship/review/CI/merge loop of about 15 turns.
