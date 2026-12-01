# LinkedIn Jobs Viewer

A small local web app for browsing LinkedIn job postings collected with your own LinkedIn account.

- **Web app** (Express + vanilla JS): search, filter, sort, and view job details, with links back to LinkedIn.
- **Scraper** (Playwright CLI): signs in with your credentials, runs a job search, and stores results in `data/jobs.json`.

Everything runs on `127.0.0.1`. Your data and session stay on your machine.

> ⚠️ Automated access to LinkedIn may violate its User Agreement and can lead to account restrictions. Keep scraping volume low and use at your own risk.

## Requirements

- Node.js **18+**

## Setup

```bash
npm install
npx playwright install chromium   # browser used by the scraper
cp .env.example .env              # then add LINKEDIN_EMAIL / LINKEDIN_PASSWORD
```

## Usage

```bash
# Optional: load fake sample jobs to try the UI without scraping
npm run seed

# Scrape jobs (defaults come from .env)
npm run scrape -- --keywords "backend engineer" --location "Remote" --pages 2

# If LinkedIn asks for 2FA / a security check, run with a visible browser and complete it
npm run scrape:headful

# Start the web app → http://127.0.0.1:3000
npm start
```

After the first successful login, session cookies are saved to `.auth/` (gitignored), so later runs don't re-enter your password. Delete `.auth/` to sign out.

## API

| Method | Path            | Description                                  |
| ------ | --------------- | -------------------------------------------- |
| GET    | `/api/jobs`     | List jobs. Query: `q`, `location`, `sort` (`newest`/`title`/`company`) |
| GET    | `/api/jobs/:id` | Get one job                                  |
| GET    | `/healthz`      | Health check                                 |

## Tests

```bash
npm test
```

## Troubleshooting

- **"No job cards found"**: LinkedIn changed its markup. Update `scraper/selectors.js`.
- **Login keeps failing**: run `npm run scrape:headful` to see what's happening, and delete `.auth/` to clear a stale session.

See [CLAUDE.md](./CLAUDE.md) for architecture and security rules.
