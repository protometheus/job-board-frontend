'use strict';

/**
 * LinkedIn job scraper (CLI).
 *
 * Signs in with YOUR credentials from .env, runs a job search, and saves the
 * results to data/jobs.json for the web app to display.
 *
 * Usage:
 *   npm run scrape -- --keywords "backend engineer" --location "Remote" --pages 2
 *   npm run scrape:headful      # visible browser; use for 2FA / security checks
 *
 * Note: automated access may violate LinkedIn's User Agreement and can get your
 * account restricted. Keep volume low and use at your own risk.
 */

const fs = require('fs');
const path = require('path');
const { config, getLinkedInCredentials } = require('../src/config');
const { createJobStore } = require('../src/jobStore');
const { SELECTORS, extractJobCards } = require('./selectors');

const STORAGE_STATE = path.join(config.authDir, 'storage-state.json');
const BASE = 'https://www.linkedin.com';
const PAGE_SIZE = 25;

function parseArgs(argv) {
  const args = {
    keywords: config.search.keywords,
    location: config.search.location,
    pages: config.search.maxPages,
    headful: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--headful') args.headful = true;
    else if (flag === '--keywords') args.keywords = argv[++i] || args.keywords;
    else if (flag === '--location') args.location = argv[++i] || args.location;
    else if (flag === '--pages') {
      const n = Number.parseInt(argv[++i], 10);
      if (!Number.isNaN(n)) args.pages = Math.min(Math.max(n, 1), 10);
    }
  }
  return args;
}

/** Random delay to keep request rate low and human-like. */
function pause(minMs = 2000, maxMs = 5000) {
  const ms = minMs + Math.floor(Math.random() * (maxMs - minMs));
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isLoginPage(url) {
  return /\/(login|uas\/login|authwall|checkpoint\/lg)/.test(url);
}

async function ensureLoggedIn(context, page, { headful }) {
  await page.goto(`${BASE}/feed/`, { waitUntil: 'domcontentloaded' });
  if (!isLoginPage(page.url())) {
    console.log('Reusing saved session.');
    return;
  }

  console.log('Signing in…');
  const { email, password } = getLinkedInCredentials();
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill(SELECTORS.login.username, email);
  await page.fill(SELECTORS.login.password, password);
  await Promise.all([
    page.waitForLoadState('domcontentloaded'),
    page.click(SELECTORS.login.submit),
  ]);

  if (page.url().includes('/checkpoint/')) {
    if (!headful) {
      throw new Error(
        'LinkedIn requires a verification step (2FA / captcha). Re-run with `npm run scrape:headful` and complete it in the browser window.'
      );
    }
    console.log('Complete the verification in the browser window (waiting up to 3 minutes)…');
    await page.waitForURL((url) => !url.toString().includes('/checkpoint/'), { timeout: 180_000 });
  }

  if (isLoginPage(page.url())) {
    throw new Error('Login failed. Check LINKEDIN_EMAIL / LINKEDIN_PASSWORD in .env.');
  }

  // Persist session cookies so future runs don't need to re-enter the password.
  fs.mkdirSync(config.authDir, { recursive: true, mode: 0o700 });
  await context.storageState({ path: STORAGE_STATE });
  fs.chmodSync(STORAGE_STATE, 0o600);
  console.log('Signed in; session saved to .auth/ (gitignored).');
}

async function scrollResults(page) {
  // LinkedIn lazy-loads cards as the results pane scrolls.
  for (let i = 0; i < 8; i += 1) {
    await page.evaluate((sel) => {
      const pane = document.querySelector(sel);
      if (pane) pane.scrollBy(0, pane.clientHeight);
      else window.scrollBy(0, window.innerHeight);
    }, SELECTORS.search.resultsPane);
    await page.waitForTimeout(400);
  }
}

async function scrapeSearch(page, { keywords, location, pages }) {
  const all = [];
  for (let p = 0; p < pages; p += 1) {
    const url = new URL(`${BASE}/jobs/search/`);
    url.searchParams.set('keywords', keywords);
    url.searchParams.set('location', location);
    url.searchParams.set('start', String(p * PAGE_SIZE));

    console.log(`Fetching results page ${p + 1}/${pages}…`);
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
    try {
      await page.waitForSelector(SELECTORS.search.card, { timeout: 15_000 });
    } catch {
      console.warn('No job cards found on this page; stopping. (Selectors may need updating in scraper/selectors.js.)');
      break;
    }
    await scrollResults(page);

    const cards = await page.$$eval(SELECTORS.search.card, extractJobCards, SELECTORS.search);
    console.log(`  found ${cards.length} jobs`);
    all.push(...cards);
    if (cards.length === 0) break;
    if (p < pages - 1) await pause();
  }
  return all;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('Playwright is not installed. Run: npm install && npx playwright install chromium');
    process.exit(1);
  }

  const browser = await chromium.launch({ headless: !args.headful });
  const context = await browser.newContext(
    fs.existsSync(STORAGE_STATE) ? { storageState: STORAGE_STATE } : {}
  );
  const page = await context.newPage();

  try {
    await ensureLoggedIn(context, page, args);
    const scrapedAt = new Date().toISOString();
    const raw = await scrapeSearch(page, args);
    const jobs = raw.map((job) => ({
      ...job,
      url: `${BASE}/jobs/view/${job.id}/`,
      searchKeywords: args.keywords,
      scrapedAt,
    }));
    const result = createJobStore(config.dataFile).upsertMany(jobs);
    console.log(`Done. Added ${result.added}, updated ${result.updated}, total stored ${result.total}.`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  // Print only the message — never dump objects that could contain credentials.
  console.error(`Scrape failed: ${err.message}`);
  process.exit(1);
});
