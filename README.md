# Job Board

A local, personal job search web app. It searches 15 public job boards at once (pick which ones in the **job boards dropdown**) and shows **US-eligible, remote-friendly tech** jobs. You get up to 250 results, 25 per page, each with the full description from the original board. It searches automatically when you open the page, and again on every search you enter.

Everything runs on `127.0.0.1`, and your data stays on your machine. No accounts or passwords are needed.

**Two parts:**
- **This repo (`claude-poc`):** the web app. Express serves the page and forwards its API calls to the backend.
- **[`claude-poc-backend`](https://github.com/protometheus/claude-poc-backend):** the Go service that does the job search (boards, filters, ranking, caching, reposts) on `127.0.0.1:8080`.

Both must be running.

## Job boards

| Board | Source | US filtering | Cached for |
| ----- | ------ | ------------ | ---------- |
| [Remotive](https://remotive.com) | JSON API (search) | Local | 12 h (Remotive asks for ≤4 requests/day) |
| [Remote OK](https://remoteok.com) | JSON API (latest feed) | Local | 1 h |
| [Himalayas](https://himalayas.app) | JSON API (search, `country=US`, 5 pages) | Board + local | 1 h |
| [Jobicy](https://jobicy.com) | JSON API (search, `geo=usa`) | Board + local | 1 h |
| [We Work Remotely](https://weworkremotely.com) | RSS feed (region field) | Local | 1 h |
| [Working Nomads](https://www.workingnomads.com) | JSON API (latest feed) | Local | 1 h |
| [Jobspresso](https://jobspresso.co) | RSS feed (location in feed) | Local | 1 h |
| [HN: Who is hiring?](https://news.ycombinator.com) | Algolia HN API (latest monthly thread) | Local (parsed from each post's first line) | 6 h |
| [Real Work From Anywhere](https://www.realworkfromanywhere.com) | RSS feed | Local (from description) | 1 h |
| [Remote First Jobs](https://remotefirstjobs.com) | RSS feed | Local (from description) | 1 h |
| [NoDesk](https://nodesk.co) | RSS feed | Local (from title/description) | 1 h |
| [Remote Woman](https://remotewoman.com) | RSS feed | Local (from description) | 1 h |
| [LaraJobs](https://larajobs.com) | RSS feed (location field) | Local | 1 h |
| [Cryptocurrency Jobs](https://cryptocurrencyjobs.co) | RSS feed | Local (from title/description) | 1 h |
| [Dribbble Jobs](https://dribbble.com/jobs) | RSS feed (location in title) | Local | 1 h |

None need an account or API key. Every listing credits its board and links to the original posting, as their terms require. How many jobs each board contributes varies: smaller feeds (NoDesk, LaraJobs, Remote Woman) often have only a few US-eligible jobs at a time.

**Filters applied to every result:**
- **US only:** the job's location must explicitly include the US ("USA Only", "United States", "Canada, USA", "North America", a US state such as "Maine" or "Austin, TX", …). Jobs listed only as "Worldwide" or "Anywhere" are excluded. For boards with no location field, eligibility comes from an explicit phrase in the description ("Remote (US)", "US-based", "Location: …", "must reside in the United States"); jobs without one are excluded, never guessed.
- **Remote-friendly:** Remote or Hybrid only. Jobs whose title says on-site or in-office only are dropped.
- **Tech roles only:** the tab is for computer/tech jobs. Non-computer engineering and technician roles ("Director of Chemical Engineering", "HVAC Technician", manufacturing QA) are excluded, and so are non-technical roles even at tech companies (sales, account management, recruiting, customer success, marketing, clinical, legal, finance). Computer-related hardware roles (embedded, firmware, FPGA) count as tech.
- **Relevance:**
  - Keywords match whole words, with plurals and other endings: "engineer" finds "engineering", but "java" doesn't match "javascript".
  - Common synonyms match too: "software engineer" ≈ "software developer", "frontend" ≈ "front-end", "ML" ≈ "machine learning".
  - Seniority words ("senior", "staff", "lead") boost results rather than being required, and filler words ("remote", "jobs") are ignored.
  - In a multi-word search, at least one word must appear in the job's title.
  - Results are ranked best-first (exact phrase in the title, then all words in the title, then partial matches), and the boards are interleaved so no single board dominates.
- **Location box:** narrows within the US (e.g. "California"). Remote jobs open to the whole US always match.
- **Posted within** (default **1 month**; options 24 hours, 3 days, 1 week, 2 weeks, 1 month, 3 months, any time): hides older postings. Jobs with no posting date are shown only under "Any time". Jobs in the **oldest third** of the chosen window (e.g. 20+ days with "Past month", about 5 days with "Past week") are highlighted with an amber card edge and tint and a leading **!**. Hover over the **!** (or focus the card) for details. The status line shows how many results are near the limit across all pages.
- **Reposted jobs:**
  - **How it decides:** the same title at the same company is treated as one job. If it was posted again more than 2 days after an earlier posting, it counts as a repost. Appearing on several boards within a day or two is a cross-listing, not a repost.
  - **What you see:** one result per job, using the newest posting. A blue **!** marks reposted jobs. Hovering over it shows the repost count and the last repost date, e.g. "Reposted 2 times · last reposted Nov 30, 2026".
  - **Posting history:** reposts are counted against a history of every posting seen. It persists across restarts and Refresh and keeps 180 days. Boards drop old listings, so detection gets better the longer the app runs.

**Caching** (SQLite, in the backend):
- Each board response is cached per its TTL, and each full search for 15 minutes.
- Paging, re-sorting and changing the age filter reuse the cached search and never call the boards again.
- The cache is **emptied every time the server starts**, and the **↻ Refresh** button empties it on demand and searches again.
- The UI doesn't show cache details.

## Requirements

- Node.js **24** only. The version is pinned in `.nvmrc`, so run `nvm install && nvm use` in the project folder. `npm install` refuses other versions (`engine-strict`), and the app exits at startup on any other major version.
- The Go backend, `claude-poc-backend` (needs Go; see its README).

## Setup and run

Start the backend first, then the web app, in two terminals:

```bash
# Terminal 1: the Job Boards API (claude-poc-backend)
cd ../claude-poc-backend && go run ./cmd/jobboard     # → http://127.0.0.1:8080

# Terminal 2: the web app (this repo)
npm install
cp .env.example .env   # optional: port and BACKEND_URL
npm start              # → http://127.0.0.1:3000
```

If the backend isn't running, the page shows "The job search service is unavailable".

**Changing the web app's port:** the backend only accepts POST requests (Refresh) from the web app's origin. If you set `PORT` to something other than 3000, also start the backend with a matching `ALLOWED_ORIGINS`, e.g. `ALLOWED_ORIGINS=http://127.0.0.1:4000,http://localhost:4000 go run ./cmd/jobboard`. Otherwise Refresh returns 403.

## API

The web app forwards these routes to the backend and nothing else; any other `/api` path returns 404. See the backend README for the full contract.

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/boards` | The selectable job boards |
| GET | `/api/boards/search` | Job board search. Query: `q`, `location`, `sources` (comma-separated board ids), `sort` (`relevance`/`newest`/`title`/`company`), `page`, `maxAge` (`1`/`3`/`7`/`14`/`30`/`90` days or `any`; default `30`). Returns `{ jobs, total, page, pages, pageSize, maxAge, nearMaxCount, sources, cached }`. Each job includes `ageDays`, `nearMaxAge`, `repostCount` and `lastRepostedAt` |
| POST | `/api/cache/clear` | Empty the job board cache (the Refresh button). JSON body `{}`. Same-origin requests only. Returns `{ cleared }` |
| GET | `/api/status` | Health and activity of the job search service, shown on the **Status** page (`/status`): overall state, uptime, version, database, searches served and each board's last fetch. HTTP 503 when the service is down |
| GET | `/healthz` | Health check of the web app itself (not forwarded) |

Requests must use `127.0.0.1` or `localhost` as the host, and POST requests must come from the app's own page. The web app checks this before forwarding, and the backend checks it again.

## Tests

```bash
npm test
```

The tests run the app against a fake backend on `127.0.0.1` and make no other network calls. The job search logic is tested in `claude-poc-backend`.

**CI:** `.github/workflows/tests.yml` runs the tests on Node 24 (read from `.nvmrc`):
- on every pull request (including drafts) when it's opened, updated, reopened or marked ready for review,
- on every push to `main`, i.e. merges.

Results appear as a summary on the Actions run page. On PRs they're also posted as a single comment, which later runs update in place.

## Troubleshooting

- **Is it working?** Open the **Status** tab (`/status`). It checks the job search service every 10 seconds: the dot pulses on each successful check, uptime counts up, and each board shows when it was last fetched and how many jobs it returned. "Degraded" means some boards are failing (details in the table); "Down" means the service or its database is unreachable.
- **"The job search service is unavailable"**: the backend isn't running, or `BACKEND_URL` points to the wrong port. Start `claude-poc-backend` (`go run ./cmd/jobboard`).
- **A board shows "Unavailable right now"**: its API is down or rate-limiting. Other boards still return results, and the failed board is retried on the next search. LaraJobs' feed currently returns 404.

See [CLAUDE.md](./CLAUDE.md) for architecture and security rules.
