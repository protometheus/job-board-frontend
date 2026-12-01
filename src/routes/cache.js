'use strict';

const express = require('express');

/**
 * POST /api/cache/clear → empties the job board cache so the next search
 * fetches fresh results. It's state-changing, so it's a POST behind the
 * Origin check (localOnly.js), and requires JSON to force a CORS preflight.
 */
function createCacheRouter(cache) {
  const router = express.Router();

  router.post('/clear', (req, res) => {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Content-Type must be application/json' });
    }
    const cleared = cache.clear();
    console.log(`[cache] cleared ${cleared} entries`);
    return res.json({ cleared });
  });

  return router;
}

module.exports = { createCacheRouter };
