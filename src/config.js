'use strict';

const path = require('path');
const { assertSupportedNode } = require('./nodeVersion');
const { parseInvites } = require('./invites');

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
 * A remote backend is allowed only as the private Cloud Run service: an https
 * *.run.app origin, called with a Google ID token (see backendAuth.js).
 */
function isRemoteBackend(origin) {
  return /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/.test(origin);
}

/** The loopback backend, or the private Cloud Run one. Anything else is refused. */
function backendOrigin(value, fallback) {
  const url = new URL(value || fallback);
  if (url.protocol === 'https:' && isRemoteBackend(url.origin)) return url.origin;
  return loopbackUrl(value, fallback);
}

/** The service account to impersonate for a remote backend; required there, ignored locally. */
function invokerAccount(origin, value) {
  if (!isRemoteBackend(origin)) return null;
  const sa = (value || '').trim();
  if (!/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(sa)) {
    throw new Error('BACKEND_INVOKER_SA must be the invoker service account email when BACKEND_URL is a run.app service');
  }
  return sa;
}

/**
 * Central, validated configuration. Every other module reads settings from
 * here instead of touching process.env directly.
 */
const backendUrl = backendOrigin(process.env.BACKEND_URL, 'http://127.0.0.1:8080');

const splitList = (value) => (value || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);

// On Cloud Run the service's own account mints the token (metadata server); locally you impersonate the invoker.
const useMetadataToken = process.env.BACKEND_AUTH === 'metadata' && isRemoteBackend(backendUrl);

/** Secret-link access for a shared deployment: off unless INVITES is set. The owner keeps resume access. */
function inviteSettings(env) {
  const list = parseInvites(env.INVITES);
  if (!list.length) return null;
  const owner = (env.INVITE_OWNER || '').trim();
  const secret = (env.INVITE_SECRET || '').trim();
  if (!list.some((i) => i.name === owner)) throw new Error('INVITE_OWNER must be one of the names in INVITES');
  if (secret.length < 32) throw new Error('INVITE_SECRET must be at least 32 characters when INVITES is set');
  return { list, owner, secret };
}

const config = Object.freeze({
  rootDir: ROOT_DIR,
  host: process.env.HOST || '127.0.0.1',
  port: toInt(process.env.PORT, 3000, { min: 1, max: 65535 }),
  // The Job Boards API (job-board-backend, Go): on this machine, or the private Cloud Run service.
  backendUrl,
  // Set only for a remote (private Cloud Run) backend: the account whose ID token authorizes calls.
  backendInvokerSa: useMetadataToken ? null : invokerAccount(backendUrl, process.env.BACKEND_INVOKER_SA),
  useMetadataToken,
  // Extra Host and Origin values the guard accepts, e.g. the private Cloud Run URL and the authenticated local tunnel.
  allowedHosts: splitList(process.env.ALLOWED_HOSTS),
  allowedOrigins: splitList(process.env.ALLOWED_ORIGINS),
  invites: inviteSettings(process.env),
});

module.exports = { config, inviteSettings, loopbackUrl, backendOrigin, isRemoteBackend, invokerAccount };
