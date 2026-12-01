'use strict';

/**
 * Runs live LinkedIn searches for the web app.
 *
 * - Scrapes run one at a time: only one Chrome instance can use the profile.
 * - An identical search already in progress is shared rather than repeated.
 * - Results are saved to the store and returned (capped at `maxResults`).
 *
 * The scrape function is injected so the service can be tested without Chrome.
 */
function createSearchService({ scrape, store, maxResults }) {
  let queue = Promise.resolve();
  const inFlight = new Map();

  function run({ keywords, location }) {
    const key = `${keywords.toLowerCase()}\u0000${location.toLowerCase()}`;
    if (inFlight.has(key)) return inFlight.get(key);

    const task = queue
      .catch(() => {}) // a failed earlier search must not block later ones
      .then(async () => {
        const jobs = (await scrape({ keywords, location, limit: maxResults })).slice(0, maxResults);
        store.upsertMany(jobs);
        const ids = new Set(jobs.map((j) => j.id));
        // Return the normalized records from the store, in scrape order.
        const saved = new Map(store.list({ limit: Infinity }).filter((j) => ids.has(j.id)).map((j) => [j.id, j]));
        return jobs.map((j) => saved.get(j.id)).filter(Boolean);
      })
      .finally(() => inFlight.delete(key));

    queue = task;
    inFlight.set(key, task);
    return task;
  }

  return { run, isBusy: () => inFlight.size > 0 };
}

module.exports = { createSearchService };
