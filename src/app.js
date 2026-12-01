'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { createJobsRouter } = require('./routes/jobs');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * Build the Express app. Dependencies (the job store) are injected so the app
 * can be tested without touching real data.
 */
function createApp({ store }) {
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

  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/jobs', createJobsRouter(store));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(express.static(PUBLIC_DIR));

  app.use((_req, res) => {
    res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  });

  // Central error handler: log details server-side, return a generic message.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
