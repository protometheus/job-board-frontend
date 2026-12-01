'use strict';

/**
 * Core scrape routine, shared by the CLI (scraper/index.js) and the web
 * server's search service. Returns jobs; storing them is the caller's job.
 *
 * Note: automated access may violate LinkedIn's User Agreement and can get your
 * account restricted. Keep volume low and use at your own risk.
 */

const { config } = require('../src/config');
const { SELECTORS, buildSearchUrl, extractJobCards } = require('./selectors');
const { findChrome, launchChrome } = require('./browser');

const BASE = 'https://www.linkedin.com';
const PAGE_SIZE = 25;
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;

/** Random delay to keep request rate low and human-like. */
function pause(minMs = 2000, maxMs = 5000) {
  const ms = minMs + Math.floor(Math.random() * (maxMs - minMs));
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isSignedInUrl(url) {
  return /^https:\/\/www\.linkedin\.com\/(feed|jobs|mynetwork|in)\b/.test(String(url));
}

async function isSignedIn(page) {
  await page.goto(`${BASE}/feed/`, { waitUntil: 'domcontentloaded' });
  return isSignedInUrl(page.url());
}

/** Show LinkedIn's sign-in page and wait for the user to finish signing in. */
async function waitForUserSignIn(page, log) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  if (isSignedInUrl(page.url())) return; // already signed in; LinkedIn redirected
  await page.bringToFront();
  log('Sign in to LinkedIn in the Chrome window ("Continue with Google", passkey, or password). Waiting up to 5 minutes…');
  await page.waitForURL(isSignedInUrl, { timeout: SIGN_IN_TIMEOUT_MS });
  log('Signed in. Session saved in .auth/chrome-profile (gitignored).');
}

async function scrollResults(page) {
  // Scroll the last card into view a few times so lazily rendered content loads.
  for (let i = 0; i < 4; i += 1) {
    await page.evaluate((sel) => {
      const cards = document.querySelectorAll(sel);
      if (cards.length) cards[cards.length - 1].scrollIntoView();
    }, SELECTORS.search.card);
    await page.waitForTimeout(500);
  }
}

async function collectResults(page, { keywords, location, limit, log }) {
  const byId = new Map();
  const maxPages = Math.ceil(limit / PAGE_SIZE);
  for (let p = 0; p < maxPages && byId.size < limit; p += 1) {
    log(`Fetching results page ${p + 1}/${maxPages}…`);
    await page.goto(buildSearchUrl({ keywords, location, start: p * PAGE_SIZE }), {
      waitUntil: 'domcontentloaded',
    });
    try {
      await page.waitForSelector(SELECTORS.search.card, { timeout: 20_000 });
    } catch {
      log('No job cards found on this page; stopping. (Selectors may need updating in scraper/selectors.js.)');
      break;
    }
    await scrollResults(page);

    const cards = await page.$$eval(SELECTORS.search.card, extractJobCards, SELECTORS.search);
    const before = byId.size;
    for (const card of cards) {
      if (byId.size >= limit) break;
      if (!byId.has(card.id)) byId.set(card.id, card);
    }
    log(`  found ${cards.length} jobs (${byId.size - before} new)`);
    if (cards.length === 0 || byId.size === before) break; // no more results
    if (byId.size < limit) await pause();
  }
  return [...byId.values()];
}

/**
 * Sign in if needed, run one search, and return up to `limit` jobs.
 * @param {{ keywords: string, location?: string, limit?: number, headful?: boolean, log?: (msg: string) => void }} opts
 */
async function scrapeJobs({ keywords, location = '', limit = config.search.maxResults, headful = false, log = console.log }) {
  const cappedLimit = Math.min(Math.max(limit, 1), config.search.maxResults);
  const launchOpts = { chromePath: findChrome(config.chromePath), profileDir: config.chromeProfileDir };

  let session = await launchChrome({ ...launchOpts, headless: !headful });
  try {
    if (!(await isSignedIn(session.page))) {
      if (!headful) {
        log('Not signed in to LinkedIn. Opening a Chrome window so you can sign in…');
        await session.close();
        session = await launchChrome({ ...launchOpts, headless: false });
      }
      await waitForUserSignIn(session.page, log);
    }

    const scrapedAt = new Date().toISOString();
    const raw = await collectResults(session.page, { keywords, location, limit: cappedLimit, log });
    return raw.map((job) => ({
      ...job,
      url: `${BASE}/jobs/view/${job.id}/`,
      searchKeywords: [keywords, location].filter(Boolean).join(' in '),
      scrapedAt,
    }));
  } finally {
    await session.close();
  }
}

module.exports = { scrapeJobs };
