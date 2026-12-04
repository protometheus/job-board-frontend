'use strict';

const path = require('path');
const { assertSupportedNode } = require('./nodeVersion');

// Every entry point loads config first.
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
 */
const config = Object.freeze({
  rootDir: ROOT_DIR,
  host: process.env.HOST || '127.0.0.1',
  port: toInt(process.env.PORT, 3000, { min: 1, max: 65535 }),
  cacheDbFile: path.join(ROOT_DIR, 'data', 'cache.db'),
  boards: Object.freeze({
    // Max jobs per job-board search (all pages together) and jobs per page.
    maxResults: toInt(process.env.BOARDS_MAX_RESULTS, 250, { min: 1, max: 250 }),
    pageSize: toInt(process.env.BOARDS_PAGE_SIZE, 25, { min: 5, max: 100 }),
  }),
});

module.exports = { config };
