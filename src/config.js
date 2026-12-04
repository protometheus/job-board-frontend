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

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * The Go backend must be on this machine: the app is local-only, and the
 * proxy must never be pointed at a remote host.
 */
function loopbackUrl(value, fallback) {
  const url = new URL(value || fallback);
  if (!['http:', 'https:'].includes(url.protocol) || !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error(`BACKEND_URL must be an http(s) URL on 127.0.0.1 or localhost (got ${url.origin})`);
  }
  return url.origin;
}

/**
 * Central, validated configuration. Every other module reads settings from
 * here instead of touching process.env directly.
 */
const config = Object.freeze({
  rootDir: ROOT_DIR,
  host: process.env.HOST || '127.0.0.1',
  port: toInt(process.env.PORT, 3000, { min: 1, max: 65535 }),
  // The Job Boards API (claude-poc-backend, Go).
  backendUrl: loopbackUrl(process.env.BACKEND_URL, 'http://127.0.0.1:8080'),
});

module.exports = { config, loopbackUrl };
