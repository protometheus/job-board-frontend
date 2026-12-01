'use strict';

const express = require('express');

const SORTS = new Set(['newest', 'title', 'company']);

/** Read a query param as a bounded string; anything else becomes ''. */
function queryString(value, max = 100) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function createJobsRouter(store, { maxResults }) {
  const router = express.Router();

  // GET /api/jobs — saved jobs only (no scraping), capped at maxResults.
  router.get('/', (req, res) => {
    const sort = queryString(req.query.sort, 20);
    const jobs = store.list({
      q: queryString(req.query.q),
      location: queryString(req.query.location),
      sort: SORTS.has(sort) ? sort : 'newest',
      limit: maxResults,
    });
    res.json({ count: jobs.length, jobs });
  });

  router.get('/:id', (req, res) => {
    const { id } = req.params;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      return res.status(400).json({ error: 'Invalid job id' });
    }
    const job = store.getById(id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    return res.json(job);
  });

  return router;
}

module.exports = { createJobsRouter };
