# CLAUDE.md

Guidance for Claude (and humans) working in this repository.

## What this project is

A **local-only** web app that displays LinkedIn job postings scraped with the owner's personal LinkedIn account.

- `src/` — Express web server (read-only view of stored jobs + JSON API)
- `public/` — static frontend (HTML/CSS/vanilla JS)
- `scraper/` — Playwright CLI that signs in to LinkedIn and saves jobs
- `data/` — JSON job store (`jobs.json` is gitignored; `sample-jobs.json` is fake seed data)
- `test/` — `node:test` tests

Commands: `npm start`, `npm run dev`, `npm run scrape`, `npm run seed`, `npm test`.

## Architecture rules

1. **Separation of concerns.** The web server never talks to LinkedIn and never reads credentials. The scraper never serves HTTP. They share only `src/jobStore.js` and `src/config.js`.
2. **Single source for config.** Read environment variables only in `src/config.js`. Other modules import `config`. Credentials are exposed only via `getLinkedInCredentials()`, and only the scraper calls it.
3. **Single gateway for data.** All reads/writes of job data go through `src/jobStore.js`, and every record passes through `normalizeJob()` before being stored or returned. If storage moves to a database (e.g. SQLite), only `jobStore.js` changes. Keep its interface (`list`, `getById`, `upsertMany`).
4. **Dependency injection.** `createApp({ store })` receives its dependencies so it can be tested with fakes. Don't `require` the store directly in routes.
5. **Selectors are isolated.** All LinkedIn DOM selectors live in `scraper/selectors.js`. When LinkedIn's markup changes, edit only that file.
6. **Small modules, small functions.** Prefer adding a new module over growing a file past ~200 lines. No dead code or commented-out code.
7. **Minimal dependencies.** Justify every new package; prefer the Node standard library. Pin to well-maintained packages only.
8. **Tests accompany changes.** New behavior in `src/` gets a test in `test/`. Run `npm test` before committing.

## Security rules

1. **Never commit secrets.** `.env`, `.auth/` (session cookies), and `data/jobs.json` are gitignored and must stay that way. Only `.env.example` with empty values is committed. Before committing, check `git status` / `git diff --cached` for credentials.
2. **Never log or print credentials or cookies.** Error handlers print `err.message` only. Never echo `.env` contents or session files into the console, chat, PRs, or issues.
3. **Bind to localhost.** The server listens on `127.0.0.1` by default. Do not change the default to `0.0.0.0`. There is no authentication, so network exposure would leak personal data.
4. **Treat scraped data as untrusted input.**
   - Frontend: render with `textContent` / `createElement`; **never use `innerHTML`**, `eval`, or inline scripts/handlers.
   - Links: only `https://www.linkedin.com/` URLs are stored or rendered; external links use `rel="noopener noreferrer"`.
5. **Keep the CSP strict.** Helmet's Content-Security-Policy allows only `'self'`. No inline scripts or styles, and no third-party CDNs. Don't loosen it to make something work. Fix the code instead.
6. **Validate all input at the boundary.** Query params are bounded strings; ids match `^[A-Za-z0-9_-]{1,64}$`; sort values come from an allowlist.
7. **Generic errors to clients.** The central error handler logs details server-side and returns `Internal server error`. Never send stack traces.
8. **Protect files at rest.** The store and session state are written with mode `0600` (dirs `0700`). Writes are atomic (temp file + rename).
9. **Be a polite, low-volume scraper.** Keep randomized delays between page loads, cap pages (max 10), reuse the saved session instead of logging in repeatedly, and never bypass captchas/2FA programmatically. The user completes them in `--headful` mode. Automated access may violate LinkedIn's User Agreement, so don't add features that increase volume or evade detection.
10. **Dependencies.** Run `npm audit` when adding or updating packages.
