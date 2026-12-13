# OWEISIA

A local, personal job search web app. It searches public job boards at once (pick which ones in the **job boards dropdown**) and shows **US-eligible, remote-friendly tech** jobs. There is no limit on results: 25 show at first and **Load more jobs** adds more, each with the full description from the original board. It searches automatically when you open the page, and again on every search you enter.

Click **Upload resume** (in the header, right of the tabs, on the Job Boards page, or on the **Resume** page) to upload your resume (PDF, Word `.docx`, `.txt` or `.md`, up to 10 MB). The backend reads the skills in it, and every job card then shows a **match ring**: it fills up and turns from red through amber to green as the job's skills match yours (gray when the job lists too few skills to judge). Hover over it for a short summary: the 0–100 score, the skills you have, the ones you're missing (marked required or nice to have), skills a similar one of yours partly covers, whether the job is above or below your level, and the years it asks for. Open the job for the full breakdown in its detail panel. The **Resume** page lists the keywords (skills) found (a skill only mentioned as "familiar with" shows with a dashed outline: it counts less in matches) and an **ATS report**: a 0–100 readability score with pass/warning/fail checks (contact details, standard headings, dates, length, measurable results, symbols, and file layout such as tables, columns and header-only contact info), plus **What an ATS sees**, the contact fields and plain text a tracking system would extract. Enter an optional **Target job** (e.g. "Senior Frontend Engineer") before uploading, or set or change it later in the Fit card (no re-upload), to also get a **Fit** card: a 0–100 score, what you have, what is missing and the nice-to-haves, and a High/Medium/Low list of what to add or change. Only the analysis is saved, never the file, its text or your contact details (those are shown once, right after the upload), and it is deleted whenever the app restarts.

On the Job Boards page the search is kept in the page URL, so a reload or bookmark brings it back. A target job entered on the Resume page becomes the default search for the rest of the browser session (kept in session storage; a search in the URL still wins). Open a job to see its details in a wide panel whose title and buttons stay pinned while the description scrolls (on narrow screens the details open as a full-screen sheet that keeps keyboard focus inside it; **← Back to jobs** or Escape returns to the list): **Apply** (or **View on** the board when there's no apply link) is the main button, a one-line summary lists company, location, workplace, salary, posting date and board, and compact **Save**, **Applied** and **Hide** toggles track the job; the **All · Saved · Applied · Hidden** tabs above the job list show their counts and list your tracked jobs (the tab is kept in the URL), cards you have opened show a muted title (titles turn blue on hover and for the selected card, and a card's salary shows as a chip), and jobs you haven't seen on an earlier visit get a **New** badge. This tracking lives in your browser's local storage. With a resume uploaded, the description marks the skills you have in green, the ones to add in amber, and the ones a similar skill of yours partly covers (e.g. MySQL by your PostgreSQL) in light amber with a dotted underline, you can sort by **Best match** (the **?** next to Sort explains the match rings), a collapsed line such as "6 skills these jobs want that you lack ▸" opens to the skills the loaded jobs ask for most that your resume lacks, and **Tailor resume to this job** opens the Resume tab's fit for that job's title. **More filters** narrows results to fully remote jobs, jobs with a salary, title levels, or leaves out companies; each filter that's on shows as a removable chip. One status line under the search shows the search progress and results, led by any resume upload message; the **↻** button beside it refreshes the results. When nothing matches, it offers one-click fixes (a longer window, clearing filters, all boards), and an unavailable board has a **Retry**. Keyboard (listed under **Keyboard shortcuts** next to the view tabs, or press `?`): `j`/`k` next/previous job, `s` save, `a` applied, `h` hide, `/` search, Escape closes the narrow-screen job sheet.

On the Resume page the upload area comes first (drop the file onto it). Once a resume is analyzed it shrinks to a one-line bar, **Resume analyzed · Replace · Delete** (you can also drop a new file anywhere on the page), and a sticky scoreboard shows the results at a glance (skills found, target fit, ATS score) with links to each card and a quiet **Print**; on narrow screens it scrolls sideways. The optional **Target job** sits in the Fit card: a compact "Add a target job" box (also before the upload), or the role in the card's header with **Change**. The Keywords card sums up roles, seniority and years in one line; the **?** beside the heading explains the match rings and the one beside **Missing a skill?** explains skill editing: remove a wrong one with its ×, or add one the reader missed. Checks and advice show a small colored dot plus a word (Fail, Warning, Pass; High, Medium, Low); the ATS report lists failures and warnings first and folds passing checks into "N checks passed", and the parsed text in **What an ATS sees** is folded too, with **Copy text** inside. Printing opens both.

Everything runs on `127.0.0.1`, and your data stays on your machine. No accounts or passwords are needed.

**Two parts:**
- **This repo (`job-board-frontend`):** the web app. Express serves the page and forwards its API calls to the backend.
- **[`job-board-backend`](https://github.com/protometheus/job-board-backend):** the Go service that does the job search (boards, filters, ranking, caching, reposts) on `127.0.0.1:8080`.

Both must be running.

## Screenshots

Job Boards page, with a sample resume's match rings:

![Job Boards page](docs/screenshots/jobs.png)

Resume page: keywords, target-job fit and ATS report (made-up sample resume):

![Resume page](docs/screenshots/resume.png)

## Job boards

| Board | Source (one batch =) | US filtering | Cached for |
| ----- | ------ | ------------ | ---------- |
| [Remote OK](https://remoteok.com) | JSON API, latest feed (the whole feed) | Local | 1 h |
| [Himalayas](https://himalayas.app) | JSON API, search with `country=US` (one page of 20) | Board + local | 1 h |
| [Jobicy](https://jobicy.com) | JSON API, `geo=usa` (one tech industry: dev, engineering, data science, devops) | Board + local | 1 h |
| [We Work Remotely](https://weworkremotely.com) | RSS (one tech category feed: full-stack, devops, front-end, back-end) | Local | 1 h |
| [HN: Who is hiring?](https://news.ycombinator.com) | Algolia HN API, latest monthly thread (the whole thread) | Local (parsed from each post's first line) | 6 h |

None need an account or API key. Every listing credits its board and links to the original posting, as their terms require.

**Which boards are included:** a board must be public, reputable and safe (an official API or feed, no scraping), with clear listings, and must regularly yield at least 10 US-eligible, remote, tech jobs with descriptions. Boards that fell below this were removed: Remotive, Working Nomads, Jobspresso, Real Work From Anywhere, Remote First Jobs, NoDesk, Remote Woman, Cryptocurrency Jobs, Dribbble Jobs, and LaraJobs (its feed is gone). The backend's CLAUDE.md has the full criteria.

**Batches:** boards are never read all at once. The first search reads one batch from each board. **Load more jobs** shows the next 25; when the loaded jobs run out, the backend reads the next batch only from the boards that have more.

**Filters applied to every result:**
- **US only:** the job's location must explicitly include the US ("USA Only", "United States", "Canada, USA", "North America", a US state such as "Maine" or "Austin, TX", …). Jobs listed only as "Worldwide" or "Anywhere" are excluded. For boards with no location field, eligibility comes from an explicit phrase in the description ("Remote (US)", "US-based", "Location: …", "must reside in the United States"); jobs without one are excluded, never guessed.
- **Remote-friendly:** Remote or Hybrid only. Jobs whose title says on-site or in-office only are dropped.
- **Has a description:** jobs without a real description are excluded.
- **Tech roles only:** the tab is for computer/tech jobs. Non-computer engineering and technician roles ("Director of Chemical Engineering", "HVAC Technician", manufacturing QA) are excluded, and so are non-technical roles even at tech companies (sales, account management, recruiting, customer success, marketing, clinical, legal, finance). Computer-related hardware roles (embedded, firmware, FPGA) count as tech.
- **Relevance:**
  - Keywords match whole words, with plurals and other endings: "engineer" finds "engineering", but "java" doesn't match "javascript".
  - Common synonyms match too: "software engineer" ≈ "software developer", "frontend" ≈ "front-end", "ML" ≈ "machine learning".
  - Seniority words ("senior", "staff", "lead") boost results rather than being required, and filler words ("remote", "jobs") are ignored.
  - In a multi-word search, at least one word must appear in the job's title.
  - Results are ranked best-first (exact phrase in the title, then all words in the title, then partial matches), and the boards are interleaved so no single board dominates.
- **Location box:** narrows within the US (e.g. "California"). Remote jobs open to the whole US always match.
- **Posted within** (default **1 month**; options 24 hours, 3 days, 1 week, 2 weeks, 1 month, 3 months, any time): hides older postings. Jobs with no posting date are shown only under "Any time". Jobs in the **oldest third** of the chosen window (e.g. 20+ days with "Past month", about 5 days with "Past week") are highlighted with an amber left card edge and a leading **!**. Hover over the **!** (or focus the card) for details. The status line shows how many loaded results are near the limit.
- **Reposted jobs:**
  - **How it decides:** the same title at the same company is treated as one job. If it was posted again more than 2 days after an earlier posting, it counts as a repost. Appearing on several boards within a day or two is a cross-listing, not a repost.
  - **What you see:** one result per job, using the newest posting. A blue **↻** marks reposted jobs. Hovering over it shows the repost count and the last repost date, e.g. "Reposted 2 times · last reposted Nov 30, 2026".
  - **Posting history:** reposts are counted against a history of every posting seen. It persists across restarts and Refresh and keeps 180 days. Boards drop old listings, so detection gets better the longer the app runs.

**Caching** (SQLite, in the backend):
- Each board batch is cached per its TTL, and each search's loaded jobs for 15 minutes.
- Re-sorting and changing the age filter reuse the loaded jobs and never call the boards again. **Load more** calls them only when the loaded jobs run out.
- The cache is **emptied every time the server starts**, and the **↻** (Refresh) button next to the status line empties it on demand and searches again.
- The UI doesn't show cache details.

## Requirements

- Node.js **24** only. The version is pinned in `.nvmrc`, so run `nvm install && nvm use` in the project folder. `npm install` refuses other versions (`engine-strict`), and the app exits at startup on any other major version.
- The Go backend, `job-board-backend` (needs Go; see its README).

## Setup and run

**First time:** clone both repos. Cloning them side by side in one folder is easiest: `npm run services:*` builds the backend from `../job-board-backend` by default (set `BACKEND_DIR` if it's elsewhere). The web app itself only needs the backend running at `BACKEND_URL`.

```bash
git clone git@github.com:protometheus/job-board-frontend.git
git clone git@github.com:protometheus/job-board-backend.git
cd job-board-frontend
nvm install && nvm use     # Node 24, from .nvmrc
npm install
```

Then the quickest way runs both services in the background:

```bash
npm run services:start     # builds and starts the backend, then the web app
npm run services:status    # is each one up?
npm run services:restart   # stop, then start (picks up new code)
npm run services:stop
```

Logs and pids are in `.run/` (`backend.log`, `web.log`). The backend checkout is expected at `../job-board-backend`; set `BACKEND_DIR` to use another path. Stop also stops a server started by hand on the usual port, but never another program using that port.

Or start them yourself, backend first, in two terminals:

```bash
# Terminal 1: the Job Boards API (job-board-backend)
cd ../job-board-backend && go run ./cmd/jobboard     # → http://127.0.0.1:8080

# Terminal 2: the web app (this repo)
npm install
cp .env.example .env   # optional: port and BACKEND_URL
npm start              # → http://127.0.0.1:3000  (or `npm run dev` to restart on file changes)
```

**Using the deployed backend instead** (private Cloud Run, no public access): run `gcloud auth application-default login` once, then set in `.env`:

```bash
BACKEND_URL=https://job-board-backend-<project-number>.us-central1.run.app
BACKEND_INVOKER_SA=job-board-invoker@<project>.iam.gserviceaccount.com
```

The proxy impersonates the invoker service account to mint a Google ID token for each backend call (cached, no key files); `npm run services:*` then skips the local backend. Note the deployed backend's cache and saved resume reset when its instance restarts.

## Deploy (Cloud Run, private)

Pushes to `main` run `.github/workflows/deploy.yml`: build the package (`scripts/package.sh`, a container image) and run every test; only if both pass, push the image and deploy it to a private Cloud Run service (`job-board-frontend`) that calls the private backend with its own service account's ID token (`BACKEND_AUTH=metadata`). A failing build or test stops the pipeline before any deploy. One-time setup, after the backend's own bootstrap: `scripts/gcp-bootstrap.sh`; run it again after the first deploy. The deployed service has no public access (the workflow checks for a 403).

To use it, open an authenticated tunnel with `npm run gcp:open` and visit http://localhost:3100 (needs `gcloud` and `roles/run.invoker` on the service). `ALLOWED_HOSTS` and `ALLOWED_ORIGINS` list the extra Host and Origin values the guard accepts; the backend's `ALLOWED_ORIGINS` includes `http://localhost:3100` so Refresh works through the tunnel.

If the backend isn't running, the page shows "The job search service is unavailable".

**Changing the web app's port:** the backend only accepts POST requests (Refresh) from the web app's origin. If you set `PORT` to something other than 3000, also start the backend with a matching `ALLOWED_ORIGINS`, e.g. `ALLOWED_ORIGINS=http://127.0.0.1:4000,http://localhost:4000 go run ./cmd/jobboard`. Otherwise Refresh returns 403.

## API

The web app forwards these routes to the backend and nothing else; any other `/api` path returns 404. See the backend README for the full contract.

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/boards` | The selectable job boards |
| GET | `/api/boards/search` | Job board search. Query: `q`, `location`, `sources` (comma-separated board ids), `sort` (`relevance`/`newest`/`title`/`company`/`match`; **Best match** is offered only with a resume), optional filters `remote` (`full`), `salary` (`listed`), `level` (`junior`,`mid`,`senior`,`staff`) and `exclude` (company names), `page`, `maxAge` (`1`/`3`/`7`/`14`/`30`/`90` days or `any`; default `30`). Returns `{ count, jobs, total, page, pageSize, hasMore, sort, maxAge, nearMaxCount, sources, cached, searchedAt }`: `total` is the jobs loaded so far, and `hasMore` says whether **Load more** can add more. Each job includes `applyUrl` (https: a direct application link when found, else the board's apply page, else the posting URL; shown as the **Apply** button), `ageDays`, `nearMaxAge`, `repostCount`, `lastRepostedAt` and `match` (`{ score, matched, missing }` against the saved resume, or `null`; newer backends add `required`, `preferred`, `level` (`match`/`above`/`below`/`""`), `yearsRequired` and `related` (`[{ skill, via }]`), all optional here) |
| GET | `/api/resume` | The saved resume interpretation (skills by category, roles, experience, and the `ats` report), or 404 when none. `parsedText` is `null` and contact values are empty here |
| PUT | `/api/resume` | Upload a resume: JSON `{ filename, contentBase64, targetRole? }` (`targetRole`: optional job title, at most 100 characters; the response then has a `target` fit report), at most 10 MB (the only route allowed a body over 10 kB: 14 MB). Same-origin only. Returns the interpretation, plus the one-time `parsedText` and contact values (never stored) |
| PUT | `/api/resume/target` | Change the target job without re-uploading: JSON `{ targetRole }` (`""` clears it; 10 kB limit). Same-origin only. Returns the interpretation with the new `target`, or 404 without a resume |
| PUT | `/api/resume/skills` | Correct the saved skills: JSON `{ add?, remove? }` with catalog names. Same-origin only. Re-runs the ATS report's skill keywords check and score, and the target fit. Returns the interpretation |
| GET | `/api/titles` | Job-title suggestions for autocomplete. Query: `q`, `limit` (1–20, default 8). Returns `{ titles }`; used by every `data-autocomplete="job-title"` input |
| GET | `/api/skills` | The skill catalog, for the Resume tab's **Add skill** suggestions |
| DELETE | `/api/resume` | Delete the saved interpretation. JSON body `{}`. Same-origin only. Returns `{ deleted }` |
| POST | `/api/cache/clear` | Empty the job board cache (the Refresh button). JSON body `{}`. Same-origin requests only. Returns `{ cleared }` |
| GET | `/healthz` | Health check of the web app itself (not forwarded) |

Requests must use `127.0.0.1` or `localhost` as the host, and POST, PUT and DELETE requests must come from the app's own page. The web app checks this before forwarding, and the backend checks it again.

## Testing

All tests use Node's built-in runner (`node:test`), Node 24, and no extra dependencies. Made-up resume text only; nothing logs resume content.

### Layers

| Layer | Where | Runs | What it checks |
| ----- | ----- | ---- | -------------- |
| Unit and component | `test/*.test.js` | `npm test` | One module at a time. Browser modules (`public/js`) run in a `vm` sandbox with a tiny fake DOM; server modules run against a fake backend on `127.0.0.1`. |
| Regression goldens | `test/regression.test.js`, `test/golden/` | `npm test` | Output that must not change by accident: the proxy allowlist, the security headers, and the rendered job cards, job detail panel and resume cards. |
| Contract fixtures | `test/fixtures/backend/` | `npm test` (used by the goldens) | Trimmed backend responses (search, search with match, resume, error), copied from `job-board-backend`'s `internal/adapter/httpapi/testdata/golden/`. A backend shape change that breaks the UI shows up as a golden diff here. |
| Live integration | `test/integration/deployed.live.test.js` | `npm run test:integration` | A running web app, local or deployed, over HTTP: pages, security headers, the proxy to the real backend, and the full resume flow. Skipped without `LIVE_BASE_URL`; never part of `npm test`. |

Shared helpers: `test/helpers/domSandbox.js` (sandbox, fake DOM, fixed clock, text outline), `test/helpers/golden.js` (golden compare, fixture loader), `test/integration/live.js` and `docx.js` (HTTP client, in-test `.docx` builder).

### Coverage

| Area | Tested by |
| ---- | --------- |
| `src/app.js`, `backendProxy.js`, `localOnly.js` (routes, host and Origin checks, body limits, 404s, headers) | `app.test.js`, `regression.test.js` (routes, headers), live suite |
| `src/backendAuth.js`, Cloud Run host handling | `backendAuth.test.js`, `deployed.test.js` |
| `src/invites.js` | `invites.test.js` |
| `src/nodeVersion.js` | `nodeVersion.test.js` |
| `scripts/bundle.js`, hashed assets | `bundle.test.js`, live suite (bundle served) |
| Pages `/`, `/resume.html`, `/about.html`, 404 page, metadata | `siteMetadata.test.js`, `jobsPage.test.js`, `uxPolish.test.js`, live suite |
| Job cards, detail panel (`jobCards`, `detailSheet`, `resultsView`, `jobTracking`, `match`, `highlight`) | `jobsPage.test.js`, `match.test.js`, `highlight.test.js`, `regression.test.js` |
| Filters, keyboard, skill gaps, dropdowns, status line, search state, title autocomplete, tracker | `jobsPage.test.js`, `searchState.test.js`, `titleAutocomplete.test.js`, `tracker.test.js` |
| Resume page (`resumeNav`, `resumeUpload`, `atsReport`, `roleFit`) | `resumePage.test.js`, `resumeUpload.test.js`, `atsReport.test.js`, `roleFit.test.js`, `regression.test.js` |
| `/api/boards`, `/api/boards/search`, `/api/titles` | `app.test.js`, live suite |
| `/api/resume` (GET, PUT, DELETE), `/target`, `/skills` | `app.test.js`, live suite (upload, retarget, edit, delete) |
| `/api/cache/clear` (allowed and foreign Origin) | `app.test.js`, live suite |
| `/healthz` | `app.test.js` |

### Known gaps

- No real-browser tests: the fake DOM does not run layout, CSS, focus or real events, so styling and keyboard behaviour are checked only by markup and class assertions.
- `public/js/boardPicker.js` has no test, and the page entry scripts (`boards.js`, `resume.js`) and the skill editor's chips are checked only through source and markup assertions.
- `GET /api/skills` is only covered by the proxy test, not the live suite.
- The live suite does not exercise the Google ID token path beyond sending `LIVE_ID_TOKEN`; resume upload accepts `.docx` only there (PDF, text and Markdown are backend tests).
- The live search depends on the public job boards, so it asserts shapes, not particular jobs.

### Run

```bash
npm test               # quiet: a dot per passing test, full details for failures
npm run test:verbose   # one line per test, with counts
node --test test/regression.test.js   # one file
```

**Goldens.** The files in `test/golden/` are compared exactly, and a difference fails the test. After an intended change, regenerate them, review the diff, and commit it with the change:

```bash
UPDATE_GOLDEN=1 npm test
git diff test/golden
```

Update `test/fixtures/backend/` by hand from the backend's golden files when its API shape changes.

**Live integration.** Against the local stack (it changes state: it uploads a made-up resume, edits and deletes it, and clears the cache, so it removes any resume saved there):

```bash
npm run services:start
LIVE_BASE_URL=http://127.0.0.1:3000 npm run test:integration
```

Optional: `LIVE_ID_TOKEN` (sent as `Authorization: Bearer`), `LIVE_HOST` (the Host header), `LIVE_ORIGIN` (the Origin of state-changing calls; default is the app's own origin on localhost, else `http://localhost:3100`).

### Post-deploy suite

After each deploy to Cloud Run, `.github/workflows/deploy.yml` runs `scripts/live-test.sh` when the repo variable `GCP_LIVE_TESTS` is `1`. The script finds the service URL, mints an ID token by impersonating the invoker service account, and runs `npm run test:integration` against the service. You can run it yourself (needs `gcloud` and `gh`; your account may impersonate the invoker): `scripts/live-test.sh`.

`scripts/gcp-bootstrap.sh` sets this up (it lets the deploy account mint the invoker's token, lets the invoker call this service, and sets `GCP_INVOKER_SA` and `GCP_LIVE_TESTS=1`). **Run it once more after this change lands.**

### CI

`.github/workflows/tests.yml` runs `npm run test:verbose` on Node 24 (read from `.nvmrc`):
- on every pull request (including drafts) when it's opened, updated, reopened or marked ready for review,
- on every push to `main`, i.e. merges.

Results appear as a summary on the Actions run page. On PRs they're also posted as a single comment, which later runs update in place. `deploy.yml` also runs `npm test` before deploying.

**Claude review:** `.github/workflows/claude-review.yml` reviews every new PR with the `review-pr` skill: a summary comment plus inline highlights of the key parts. It needs the `CLAUDE_CODE_OAUTH_TOKEN` repo secret.

## Troubleshooting

- **"The job search service is unavailable"**: the backend isn't running, or `BACKEND_URL` points to the wrong port. Start `job-board-backend` (`go run ./cmd/jobboard`).
- **A board shows "Unavailable right now"**: its API is down or rate-limiting. Other boards still return results, and the failed board is retried on the next search. LaraJobs' feed currently returns 404.

See [CLAUDE.md](./CLAUDE.md) for architecture and security rules.
