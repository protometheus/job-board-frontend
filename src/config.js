'use strict';

const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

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
  dataFile: path.join(ROOT_DIR, 'data', 'jobs.json'),
  authDir: path.join(ROOT_DIR, '.auth'),
  search: Object.freeze({
    keywords: process.env.SEARCH_KEYWORDS || 'software engineer',
    location: process.env.SEARCH_LOCATION || 'United States',
    maxPages: toInt(process.env.SEARCH_MAX_PAGES, 2, { min: 1, max: 10 }),
  }),
});

/**
 * Credentials are exposed through a function (not the frozen config object)
 * so they are never accidentally serialized or logged along with config.
 */
function getLinkedInCredentials() {
  const email = process.env.LINKEDIN_EMAIL;
  const password = process.env.LINKEDIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      'LINKEDIN_EMAIL and LINKEDIN_PASSWORD must be set in .env (see .env.example).'
    );
  }
  return { email, password };
}

module.exports = { config, getLinkedInCredentials };
