'use strict';

const express = require('express');

/**
 * Forwards the Job Boards API to the Go backend (job-board-backend).
 *
 * The browser only ever talks to this server, so requests stay same-origin
 * (no CORS). Only the routes below are forwarded; everything else under /api
 * is a 404 here. The browser's Origin header is passed through so the backend
 * can apply its own CSRF check; Host is set to the backend's own address.
 */
const ROUTES = [
  { method: 'GET', path: '/boards' },
  { method: 'GET', path: '/boards/search' },
  { method: 'POST', path: '/cache/clear' },
  { method: 'GET', path: '/resume' },
  { method: 'PUT', path: '/resume' },
  { method: 'PUT', path: '/resume/target' },
  { method: 'PUT', path: '/resume/skills' },
  { method: 'GET', path: '/skills' },
  { method: 'GET', path: '/titles' },
  { method: 'DELETE', path: '/resume' },
];

/** Body-size limits: 10 kB everywhere, except a resume upload (a base64 file of at most 10 MB is about 13.3 MB). */
const BODY_LIMIT = '10kb';
const RESUME_BODY_LIMIT = '14mb';

const FORWARDED_HEADERS = ['content-type', 'origin', 'accept'];
const TIMEOUT_MS = 100_000; // a cold search fans out to 15 boards

/**
 * A remote (private) backend needs a Google ID token: getAuthHeaders returns the
 * Authorization header for it. A client-supplied Authorization is never forwarded.
 *
 * @param {{ backendUrl: string, fetchImpl?: typeof fetch, log?: (msg: string) => void,
 *   getAuthHeaders?: () => Promise<Record<string, string>> }} deps
 */
function createBackendProxy({ backendUrl, fetchImpl = fetch, log = (msg) => console.error(msg), getAuthHeaders = async () => ({}) }) {
  const router = express.Router();

  for (const route of ROUTES) {
    router[route.method.toLowerCase()](route.path, async (req, res) => {
      const target = new URL(`/api${route.path}`, backendUrl);
      target.search = new URL(req.originalUrl, 'http://placeholder').search;

      const headers = {};
      for (const name of FORWARDED_HEADERS) if (req.headers[name]) headers[name] = req.headers[name];

      try {
        Object.assign(headers, await getAuthHeaders());
        const upstream = await fetchImpl(target, {
          method: route.method,
          headers,
          // express.json() has already parsed and size-limited the body.
          body: route.method === 'GET' ? undefined : JSON.stringify(req.body ?? {}),
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const body = await upstream.text();
        res.status(upstream.status).type(upstream.headers.get('content-type') || 'application/json').send(body);
      } catch (err) {
        log(`[proxy] ${route.method} ${route.path} failed: ${err.message}`);
        res.status(502).json({ error: 'The job search service is unavailable. Is job-board-backend running?' });
      }
    });
  }

  return router;
}

module.exports = { createBackendProxy, ROUTES, BODY_LIMIT, RESUME_BODY_LIMIT };
