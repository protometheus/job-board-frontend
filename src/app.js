'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { createBackendProxy, BODY_LIMIT, RESUME_BODY_LIMIT } = require('./backendProxy');
const { createLocalOnlyGuard } = require('./localOnly');
const { createInviteGate, createOwnerOnly } = require('./invites');

const HASHED_ASSET = /\.[0-9a-f]{10}\.js$/;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * Build the Express app: it serves the frontend and forwards the Job Boards
 * API to the Go backend. Dependencies are injected so tests can use a fake backend.
 *
 * @param {{ backendUrl: string, port: number, fetchImpl?: typeof fetch, getAuthHeaders?: () => Promise<Record<string, string>>,
 *   extraHosts?: string[], extraOrigins?: string[],
 *   invites?: { list: {name: string, token: string}[], owner: string, secret: string } }} deps
 */
function createApp({ backendUrl, port, fetchImpl, getAuthHeaders, extraHosts, extraOrigins, invites }) {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
    })
  );

  app.use(createLocalOnlyGuard({ port, extraHosts, extraOrigins }));
  if (invites) {
    app.use(createInviteGate({ invites: invites.list, secret: invites.secret }));
    app.use('/api', createOwnerOnly(invites.owner));
  }
  // The resume upload (exactly PUT /api/resume, not /api/resume/target) gets the larger limit first;
  // a body parsed there is skipped by the general parser.
  app.put('/api/resume', express.json({ limit: RESUME_BODY_LIMIT }));
  app.use(express.json({ limit: BODY_LIMIT }));

  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api', createBackendProxy({ backendUrl, fetchImpl, getAuthHeaders }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(
    express.static(PUBLIC_DIR, {
      extensions: ['html'],
      setHeaders: (res, file) => {
        // Content-hashed bundles (scripts/bundle.js) never change, so cache them for a year.
        if (HASHED_ASSET.test(file)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    })
  );

  app.use((_req, res) => {
    res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  });

  // Central error handler: log details server-side, return a generic message.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[error]', err.message);
    const known = { 'entity.parse.failed': [400, 'Invalid JSON'], 'entity.too.large': [413, 'Request body too large'] };
    const [status, message] = known[err.type] || [500, 'Internal server error'];
    res.status(status).json({ error: message });
  });

  return app;
}

module.exports = { createApp };
