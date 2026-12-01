'use strict';

const express = require('express');
const { SORT_KEYS, MAX_AGE_KEYS, DEFAULT_MAX_AGE } = require('../boards/boardSearch');

function queryString(value, max = 100) {
  return typeof value === 'string' ? value.trim().slice(0, max) : null;
}

/**
 * GET is appropriate here: board searches only read public data and don't act
 * on any user account, so they're safe to trigger from a page load.
 */
function createBoardsRouter(boardSearch) {
  const router = express.Router();
  const known = new Set(boardSearch.listProviders().map((p) => p.id));

  // GET /api/boards → the selectable job boards
  router.get('/', (_req, res) => res.json({ boards: boardSearch.listProviders() }));

  // GET /api/boards/search?q=&location=&sources=remotive,jobicy&sort=relevance&page=1&maxAge=30
  router.get('/search', async (req, res, next) => {
    const keywords = queryString(req.query.q ?? '');
    const location = queryString(req.query.location ?? '');
    const rawSources = queryString(req.query.sources ?? '', 200);
    const sort = queryString(req.query.sort ?? 'relevance', 20);
    const pageText = queryString(req.query.page ?? '1', 4);
    const maxAge = queryString(req.query.maxAge ?? DEFAULT_MAX_AGE, 4);
    if ([keywords, location, rawSources, sort, pageText, maxAge].includes(null)) {
      return res.status(400).json({ error: 'q, location, sources, sort, page and maxAge must each be given once' });
    }
    if (!MAX_AGE_KEYS.includes(maxAge)) {
      return res.status(400).json({ error: `maxAge must be one of: ${MAX_AGE_KEYS.join(', ')} (days)` });
    }
    const sources = rawSources.split(',').map((s) => s.trim()).filter(Boolean);
    if (sources.length === 0 || sources.some((s) => !known.has(s))) {
      return res.status(400).json({ error: `sources must be a comma-separated subset of: ${[...known].join(', ')}` });
    }
    if (!SORT_KEYS.includes(sort)) {
      return res.status(400).json({ error: `sort must be one of: ${SORT_KEYS.join(', ')}` });
    }
    if (!/^[1-9]\d{0,3}$/.test(pageText)) {
      return res.status(400).json({ error: 'page must be a positive integer' });
    }

    try {
      const result = await boardSearch.search({ keywords, location, sources, sort, page: Number(pageText), maxAge });
      return res.json({ count: result.jobs.length, ...result });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createBoardsRouter };
