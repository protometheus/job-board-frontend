'use strict';

const path = require('path');
const { assertSupportedNode } = require('./nodeVersion');

// Every entry point (server, scraper CLI, seed script) loads config first.
assertSupportedNode();

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const ROOT_DIR = path.join(__dirname, '..');

function toInt(value, fallback, { min, max }) {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

/**
 * Central, validated configuration. Every other module reads settings from
 * here instead of touching process.env directly.
 *
 * There are deliberately no LinkedIn credentials here: the user signs in
 * interactively in Chrome and the session lives in the Chrome profile.
 */
const config = Object.freeze({
  rootDir: ROOT_DIR,
  host: process.env.HOST || '127.0.0.1',
  port: toInt(process.env.PORT, 3000, { min: 1, max: 65535 }),
  dataFile: path.join(ROOT_DIR, 'data', 'jobs.json'),
  cacheDbFile: path.join(ROOT_DIR, 'data', 'cache.db'),
  chromePath: process.env.CHROME_PATH || '',
  chromeProfileDir: path.join(ROOT_DIR, '.auth', 'chrome-profile'),
  boards: Object.freeze({
    // Max jobs per job-board search (all pages together) and jobs per page.
    maxResults: toInt(process.env.BOARDS_MAX_RESULTS, 250, { min: 1, max: 250 }),
    pageSize: toInt(process.env.BOARDS_PAGE_SIZE, 25, { min: 5, max: 100 }),
  }),
  // LinkedIn tab (scraping a personal account, so kept lower).
  search: Object.freeze({
    keywords: process.env.SEARCH_KEYWORDS || 'software engineer',
    location: process.env.SEARCH_LOCATION || 'United States',
    // Hard cap on jobs scraped per search and returned per API response.
    maxResults: toInt(process.env.SEARCH_MAX_RESULTS, 100, { min: 1, max: 100 }),
  }),
});

module.exports = { config };
