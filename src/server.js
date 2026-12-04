'use strict';

const { config } = require('./config');
const { createApp } = require('./app');
const { createJobStore } = require('./jobStore');
const { createSearchService } = require('./searchService');
const { createCache, createPostingHistory } = require('./db');
const { createBoardSearch } = require('./boards/boardSearch');
const { PROVIDERS } = require('./boards/providers');
const { fetchJson, fetchText } = require('./boards/http');
const { scrapeJobs } = require('../scraper/scrape');

const store = createJobStore(config.dataFile);
const searchService = createSearchService({
  scrape: (opts) => scrapeJobs({ ...opts, log: (msg) => console.log(`[scrape] ${msg}`) }),
  store,
  maxResults: config.search.maxResults,
});

const cache = createCache(config.cacheDbFile);
// Start every service run with an empty cache, so results are never stale after a restart.
console.log(`[cache] reset on startup (${cache.clear()} entries removed)`);
// Posting history persists across restarts (it's how reposts are detected); only very old rows are dropped.
const history = createPostingHistory(config.cacheDbFile);
history.purgeOld();
const boardSearch = createBoardSearch({
  providers: PROVIDERS,
  cache,
  history,
  fetchJson,
  fetchText,
  maxResults: config.boards.maxResults,
  pageSize: config.boards.pageSize,
});

const app = createApp({
  store,
  searchService,
  boardSearch,
  cache,
  port: config.port,
  maxResults: config.search.maxResults,
});

const server = app.listen(config.port, config.host, () => {
  console.log(`Job Board running at http://${config.host}:${config.port}`);
  if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
    console.warn('WARNING: server is not bound to localhost; your job data is reachable from the network.');
  }
});

// A LinkedIn search can include a sign-in (up to 5 min) plus scraping.
server.requestTimeout = 10 * 60_000;

// Purge expired cache rows hourly; unref so it never keeps the process alive.
setInterval(() => cache.purgeExpired(), 60 * 60_000).unref();
