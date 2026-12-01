'use strict';

/**
 * The 15 public job board sources (no API key or account required). Every
 * result is limited to US-eligible, remote-friendly jobs by boardSearch.js.
 *
 * To add a board: add a provider (apiBoards.js for JSON APIs, rssBoards.js for
 * RSS feeds), list it here, add its host to ALLOWED_HOSTS in ../http.js, and
 * add a fixture test. Bump a provider's `cacheVersion` when its query or
 * mapping changes so stale cached responses aren't reused.
 */

const api = require('./apiBoards');
const rss = require('./rssBoards');
const { hackernews } = require('./hackerNews');

const PROVIDERS = [
  api.remotive,
  api.remoteok,
  api.himalayas,
  api.jobicy,
  rss.weworkremotely,
  api.workingnomads,
  rss.jobspresso,
  hackernews,
  rss.realworkfromanywhere,
  rss.remotefirstjobs,
  rss.nodesk,
  rss.remotewoman,
  rss.larajobs,
  rss.cryptocurrencyjobs,
  rss.dribbble,
];

module.exports = { PROVIDERS };
