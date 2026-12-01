'use strict';

const express = require('express');

/** Bounded, trimmed string from a JSON body field; null if invalid. */
function bodyString(value, { max, required }) {
  if (value === undefined || value === null) return required ? null : '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length > max || (required && !trimmed)) return null;
  return trimmed;
}

function createSearchesRouter(searchService) {
  const router = express.Router();

  // POST /api/searches  { keywords, location? } → live scrape, up to 100 jobs
  router.post('/', async (req, res, next) => {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Content-Type must be application/json' });
    }
    const keywords = bodyString(req.body && req.body.keywords, { max: 100, required: true });
    const location = bodyString(req.body && req.body.location, { max: 100, required: false });
    if (keywords === null || location === null) {
      return res.status(400).json({ error: 'keywords (1-100 chars) is required; location is optional (max 100 chars)' });
    }

    try {
      const jobs = await searchService.run({ keywords, location });
      return res.json({ count: jobs.length, jobs });
    } catch (err) {
      console.error('[search] scrape failed:', err.message);
      return res.status(502).json({ error: 'LinkedIn search failed. Check the server log and try again.' });
    }
  });

  return router;
}

module.exports = { createSearchesRouter };
