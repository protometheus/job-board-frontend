# CLAUDE.md

Guidance for Claude (and humans) working in this repository.

## What this project is

A **local-only** personal job search web app. Its **Job Boards** page (`/`) searches 15 public job boards (JSON APIs, RSS feeds, and the HN "Who is hiring?" thread; selectable in a dropdown checklist). It returns **only US-eligible, remote-friendly tech** jobs, up to 250 per search, 25 per page, with descriptions. Results are memoized in SQLite.

Layout:

- `src/` — Express server
  - `routes/` — HTTP only: validate input and shape responses
  - `boards/` — job board search: `providers/` (`index.js` lists the boards; `apiBoards.js`, `rssBoards.js`, `hackerNews.js`; shared `helpers.js` incl. the `rssBoard()` factory), `boardSearch.js` (filter, rank, merge, paginate), `usOnly.js` (US-eligibility policy), `normalize.js` (sanitizing), `http.js` (the only outbound HTTP), `rss.js`
  - `db.js` — SQLite (`node:sqlite`, `data/cache.db`): the memo cache, plus the persistent posting history used for repost detection
  - `localOnly.js` — Host/Origin guard
- `public/` — static frontend: `index.html` (Job Boards) and `about.html`, plus `js/common.js` (shared rendering) and `js/boards.js`
- `test/` — `node:test` tests, no network needed

Commands: `npm start`, `npm run dev`, `npm test`. **Node 24 only.** `.nvmrc` is the single source of truth. It's enforced by `engines` ("24.x") with `engine-strict` in `.npmrc`, by a startup check in `src/nodeVersion.js` (run from `config.js`), and by CI, which reads `.nvmrc`. To change the version, update all four together; don't add support for other majors.

## Testing defaults

These are the user's settings for this project. Change them only when the user asks.

- **Run tests automatically after changes: no.** Don't run the test suite after each edit, before committing, or before opening a PR. Run tests only when:
  - the user invokes `/run-tests` (`.claude/skills/run-tests/`),
  - the user explicitly asks for a test run, or
  - a change is **large** (next rule).
- **Large changes: invoke the `run-tests` skill once, when the change is finished.** Run it after the last edit and before reporting the work as done, committing or opening a PR. Never run it after each edit along the way. Measure the whole change, working tree plus branch versus GitHub's `main` (`git fetch -q origin main`, then `git diff --numstat origin/main...HEAD` and `git diff --numstat`). A change is large if **any** of these is true:
  1. it changes **3 or more source files** (`src/`, `public/js/`), counting new and deleted files;
  2. it adds or changes **150 or more lines** in source files, excluding `test/`, docs and CSS;
  3. it touches a **policy or core module**: `src/boards/boardSearch.js`, `usOnly.js`, `techRoles.js`, `relevance.js`, `reposts.js`, `normalize.js`, `http.js`, `src/db.js`, `src/localOnly.js`, `src/app.js` or `src/config.js`;
  4. it **adds or removes a job board provider**, or changes `package.json` / `package-lock.json`, `.nvmrc`, `.npmrc` or `.github/workflows/`;
  5. it **moves or renames** source files (a refactor).

  Everything else counts as small and gets no test run: docs-only edits, CSS or copy tweaks, or a fix of about 30 lines or fewer in one non-core file.
  - Pass `--live` too when the change touches providers or the filter pipeline (rules 3–4 for `src/boards/`) and the server is already running. Don't start the server just for this.
  - In the report, say which rule triggered the run, e.g. "Ran tests: large change (rule 3, `techRoles.js`)".
- **Still write tests.** New behavior gets a test (rule 10 below), even when the tests aren't run.
- **CI still runs the suite on every PR and merge.** Report CI results when you open or merge a PR.

## Reviews

- **Invoke the `review-pr` skill (`.claude/skills/review-pr/`) on every change, once it's finished.** Run it after the last edit and before committing, opening a PR, or reporting the work as done. Any size of change counts. For a docs-only change the review is quick, but it still runs.
- **Order:** finish the edits → `run-tests` if the change is large → `review-pr` → commit / PR. If the review fixes must-fix issues, they're part of the same change. Re-apply the large-change rule to the result.
- **If a PR already exists,** the review is posted on it as one comment (marker `<!-- claude-review -->`), which later reviews update in place.
- **The review never merges.** Merging still needs the user's request.
- **The user can review any PR on demand** with `/review-pr <number>`.

## Architecture rules

1. **Layered flow: routes → service → providers/store.** Routes only validate input and shape responses. The service (`boardSearch.js`) coordinates. Providers and the store (`db.js`) do the I/O. Nothing skips a layer.
2. **Adding a job board** means:
   - a provider in `src/boards/providers/` (use `rssBoard()` for RSS feeds),
   - an entry in `providers/index.js`,
   - its host in `ALLOWED_HOSTS` (`src/boards/http.js`),
   - a fixture test (the allowlist test checks every provider's request hosts automatically).

   Only add boards that are public (no key or account) and that expose a location, or an explicit US-eligibility statement, plus a posting date. Providers map raw records onto `normalizeBoardJob()` input and do nothing else. Bump a provider's `cacheVersion` when its query or mapping changes.
3. **Policies live in one place each.** Don't re-implement these elsewhere:
   - US-only eligibility: `usOnly.js`
   - Tech-only roles: `techRoles.js`. When adjusting it, calibrate against live board titles and add the case to `test/techRoles.test.js`.
   - Keyword matching, synonyms and scoring: `relevance.js`
   - Duplicate collapsing and repost detection (same title + company, posts more than 2 days apart): `reposts.js`. The posting history (`createPostingHistory` in `db.js`) is separate from the cache. It is **not** cleared on startup or by Refresh, and only rows older than 180 days are purged.
   - Remote-friendly rule and the filter/rank pipeline: `boardSearch.js`
   - Result cap: `config.boards.maxResults` = 250

   Don't raise the caps or add an "unlimited" path.
4. **Cache, then shape.** Each full search is memoized (`db.js`), uncapped. Everything the user can toggle without re-searching is applied *after* the cache, in this order: age filter (`maxAge`, default 30 days) → 250 cap (by relevance) → sort → page. Paging, re-sorting and changing the age limit therefore never trigger new upstream requests. Bump `SEARCH_CACHE_VERSION` when cached filtering or ranking changes. The cache is cleared on every server start (`server.js`) and on demand via `POST /api/cache/clear` (the Refresh button). The cache is an implementation detail: don't surface cache state (hit/miss, timestamps) in the UI.
5. **Single source for config.** Read environment variables only in `src/config.js`.
6. **Single gateways for data.** SQL lives only in `src/db.js`. Board records go only through `normalizeBoardJob()`.
7. **Dependency injection.** `createApp`, `createBoardSearch`, `createCache` and `createPostingHistory` receive their dependencies, so tests use fakes and `:memory:` SQLite. Only `src/server.js` wires real implementations.
8. **Small modules, small functions.** Prefer a new module over growing a file past ~200 lines. No dead code or commented-out code.
9. **Minimal dependencies.** Prefer the Node standard library (`node:sqlite`, `fetch`, `node:test`). Justify every new package.
10. **Tests accompany changes.** New behavior gets a test (write it with the change). See **Testing defaults** above for when to *run* tests. CI (`.github/workflows/tests.yml`) runs the suite on Node 24 (from `.nvmrc`) for every PR, including drafts, and on merges to `main`, and posts a summary comment on the PR. Tests must stay hermetic: no network, no real data files.

## Security rules

1. **No credentials.** Every job board used is public: no API keys, accounts or passwords. Don't add credential fields to `.env`, config, or code.
2. **Never commit secrets or personal data.** `.env` and `data/` (`cache.db` and any legacy files) are gitignored and must stay that way. Check `git status` / `git diff --cached` before committing. Error handlers print `err.message` only.
3. **Bind to localhost, and block other sites.** The server listens on `127.0.0.1`; don't change the default to `0.0.0.0`. `src/localOnly.js` stays in front of every route:
   - **Host check:** blocks DNS rebinding.
   - **Origin check on non-GET requests:** blocks CSRF.
   - **JSON-only state-changing requests** (`POST /api/cache/clear`), which forces a CORS preflight that the server doesn't answer.

   Never add CORS headers, and never make a GET request change state. GET is allowed for job board searches only because they read public data.
4. **Outbound requests: fixed allowlist only (no SSRF).** All job board traffic goes through `src/boards/http.js`, which enforces:
   - HTTPS to `ALLOWED_HOSTS` only, with no redirects
   - a timeout and a response-size cap
   - a generic User-Agent

   Never build an outbound URL host from user input, and never send personal data (name, email, account details) to a job board.
5. **Treat all third-party data as untrusted.**
   - **Server:** every record is sanitized. Text is stripped of tags and entity-decoded. Descriptions become plain text via `htmlToText()`. Only `https:` URLs are kept.
   - **Frontend:** render with `textContent` / `createElement` only. **Never use `innerHTML`**, `eval`, inline scripts or handlers, or render third-party HTML. External links use `target="_blank" rel="noopener"`.
6. **SQL safety.** Use only prepared statements with bound parameters (`db.js`); never interpolate values into SQL. The DB file is mode `0600`.
7. **Keep the CSP strict.** Helmet's CSP allows only `'self'`: no inline scripts or styles, and no third-party CDNs. Don't loosen it. Fix the code instead.
8. **Validate all input at the boundary.** Query params are single bounded strings. `sources` and `sort` come from allowlists, `page` is a positive integer, and ids match strict patterns.
9. **Generic errors to clients.** Log details server-side and return generic messages. One failing job board reports "Unavailable right now" and never fails the whole search.
10. **Protect files at rest.** Data files use mode `0600`.
11. **Respect each job board's terms.**
    - Credit the board by name and link directly to the original posting (Remotive, Remote OK and Jobicy require this).
    - Don't use board logos (Remote OK's is trademarked).
    - Keep each provider's cache TTL. Remotive asks for at most about 4 requests a day, hence its 12-hour TTL.
    - Don't scrape individual job pages on board sites; use their APIs and feeds.
12. **Dependencies.** Run `npm audit` when adding or updating packages.
13. **CI least privilege.** The workflow defaults to `contents: read`. Only the comment job gets `pull-requests: write`, and it skips fork PRs. Never add secrets to the workflow, and never use `pull_request_target` to run PR code.
