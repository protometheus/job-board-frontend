'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { createJobsRouter } = require('./routes/jobs');
const { createSearchesRouter } = require('./routes/searches');
const { createBoardsRouter } = require('./routes/boards');
const { createCacheRouter } = require('./routes/cache');
const { createLocalOnlyGuard } = require('./localOnly');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * Build the Express app. Dependencies are injected so the app can be tested
 * without touching real data or launching Chrome.
 *
 * @param {{ store: object, searchService: object, boardSearch: object, cache: object, port: number, maxResults: number }} deps
 */
function createApp({ store, searchService, boardSearch, cache, port, maxResults }) {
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

  app.use(createLocalOnlyGuard({ port }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/jobs', createJobsRouter(store, { maxResults }));
  app.use('/api/searches', createSearchesRouter(searchService));
  app.use('/api/boards', createBoardsRouter(boardSearch));
  app.use('/api/cache', createCacheRouter(cache));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

  app.use((_req, res) => {
    res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  });

  // Central error handler: log details server-side, return a generic message.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[error]', err.message);
    const status = err.type === 'entity.parse.failed' ? 400 : 500;
    res.status(status).json({ error: status === 400 ? 'Invalid JSON' : 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
