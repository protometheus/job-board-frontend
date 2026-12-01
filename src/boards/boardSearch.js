'use strict';

/**
 * Searches the selected public job boards in parallel and merges the results.
 *
 * - US only: every job must be explicitly open to the United States (usOnly.js).
 * - Relevance: every board's results are scored the same way, so loose
 *   board-side search can't flood the results with unrelated jobs.
 * - Memoized at two levels in SQLite: per provider request (respects each
 *   board's rate expectations) and per whole search (repeat → instant).
 * - One failing board never fails the whole search.
 */

const { isUsLocation, isUsAlias, isNationwideUs } = require('./usOnly');

const SEARCH_TTL_MS = 15 * 60_000;
const SEARCH_CACHE_VERSION = 7; // bump when filtering/ranking logic changes
const MAX_STORED = 1000; // jobs kept per cached search, before the age filter and cap
const DAY_MS = 24 * 60 * 60_000;

/** "Posted within" choices (days); 'any' disables the filter. */
const MAX_AGE_OPTIONS = { 1: 1, 3: 3, 7: 7, 14: 14, 30: 30, 90: 90, any: null };
const DEFAULT_MAX_AGE = '30';
// Flag jobs in the oldest third of the allowed window (e.g. 20+ days of 30, ~4.7+ days of 7).
const NEAR_MAX_FRACTION = 2 / 3;

/**
 * Adds ageDays (fractional, null if the board gave no date) and nearMaxAge
 * (true when the posting is close to the selected limit).
 */
function withAge(job, nowMs, maxDays) {
  const posted = Date.parse(job.postedAt);
  if (Number.isNaN(posted)) return { ...job, ageDays: null, nearMaxAge: false };
  const ageDays = Math.max(0, (nowMs - posted) / DAY_MS);
  const nearMaxAge = maxDays !== null && ageDays >= maxDays * NEAR_MAX_FRACTION && ageDays <= maxDays;
  return { ...job, ageDays: Math.round(ageDays * 10) / 10, nearMaxAge };
}

const SORTERS = {
  relevance: null, // keep the ranked, interleaved order
  newest: (a, b) => (b.postedAt || '').localeCompare(a.postedAt || ''),
  title: (a, b) => a.title.localeCompare(b.title),
  company: (a, b) => a.company.localeCompare(b.company),
};
const SORT_KEYS = Object.keys(SORTERS);

const ONSITE_ONLY = /\b(on-?site|in[- ]office|in[- ]person)\b/i;
const REMOTE_WORDS = /\b(remote|hybrid|wfh|work from home)\b/i;

/**
 * Remote-friendly policy: the job must be Remote or Hybrid, and its title must
 * not say it's on-site only (some boards list on-site roles in remote feeds).
 */
function isRemoteFriendly(job) {
  if (!REMOTE_WORDS.test(job.workplaceType)) return false;
  return !(ONSITE_ONLY.test(job.title) && !REMOTE_WORDS.test(job.title));
}

function normalizeQuery(s) {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

function terms(keywords) {
  return normalizeQuery(keywords).split(' ').filter(Boolean);
}

/**
 * Relevance score; 0 means "not a match".
 *   +4 all terms in the title, +2 some terms in the title, +1 all terms anywhere.
 */
function relevance(job, keywordTerms) {
  if (keywordTerms.length === 0) return 1;
  const title = job.title.toLowerCase();
  const inTitle = keywordTerms.filter((t) => title.includes(t)).length;
  const allAnywhere = keywordTerms.every((t) => job.searchText.includes(t));
  return (inTitle === keywordTerms.length ? 4 : 0) + (inTitle > 0 ? 2 : 0) + (allAnywhere ? 1 : 0);
}

/**
 * The location box narrows within the US (e.g. "California"). Remote jobs open
 * to the whole US ("USA Only") match any US location; "USA" itself adds nothing.
 */
function matchesLocation(job, location) {
  if (!location || isUsAlias(location)) return true;
  const needle = location.toLowerCase();
  return job.location.toLowerCase().includes(needle) || job.workplaceType.toLowerCase() === needle || isNationwideUs(job.location);
}

/** Round-robin across sources so no single board dominates the top results. */
function interleave(lists) {
  const out = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i += 1) for (const list of lists) if (i < list.length) out.push(list[i]);
  return out;
}

/** De-duplicate by URL and by title+company (boards repost the same job under new URLs). */
function dedupe(jobs) {
  const seen = new Set();
  return jobs.filter((job) => {
    const keys = [job.url, `${job.title}|${job.company}`.toLowerCase()];
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

function toPublicJob({ searchText, ...job }) {
  return job;
}

/**
 * @param {{ providers: object[], cache: object, fetchJson: Function, fetchText: Function,
 *           maxResults: number, pageSize: number }} deps
 */
function createBoardSearch({ providers, cache, fetchJson, fetchText, maxResults, pageSize, now = Date.now }) {
  const byId = new Map(providers.map((p) => [p.id, p]));

  async function fetchProvider(provider, keywords) {
    // Feed-style providers ignore keywords, so one cached feed serves every query.
    const scope = provider.searchesServerSide ? normalizeQuery(keywords) : '*feed*';
    const key = `provider:v${provider.cacheVersion || 1}:${provider.id}:${scope}`;
    return cache.memoize(key, provider.ttlMs, () => provider.fetchJobs({ keywords }, { fetchJson, fetchText }));
  }

  function rank(jobs, keywordTerms, location) {
    return jobs
      .filter((job) => isUsLocation(job.location) && isRemoteFriendly(job) && matchesLocation(job, location))
      .map((job) => ({ job, score: relevance(job, keywordTerms) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score) // stable: the board's own order breaks ties
      .map(({ job }) => job);
  }

  async function runSearch({ keywords, location, sources }) {
    const selected = sources.map((id) => byId.get(id));
    const settled = await Promise.allSettled(selected.map((p) => fetchProvider(p, keywords)));
    const keywordTerms = terms(keywords);

    const lists = [];
    const sourceInfo = selected.map((provider, i) => {
      const result = settled[i];
      const info = { id: provider.id, name: provider.name, homepage: provider.homepage };
      if (result.status === 'rejected') {
        console.error(`[boards] ${provider.id} failed:`, result.reason && result.reason.message);
        lists.push([]);
        return { ...info, count: 0, error: 'Unavailable right now' };
      }
      const jobs = rank(result.value.value, keywordTerms, location);
      lists.push(jobs);
      return { ...info, count: jobs.length, cached: result.value.cached, fetchedAt: new Date(result.value.createdAt).toISOString() };
    });

    // Not capped at maxResults yet: the age filter runs after the cache, then the cap.
    const jobs = dedupe(interleave(lists)).slice(0, MAX_STORED).map(toPublicJob);
    return { jobs, sources: sourceInfo };
  }

  /** Full (unpaged) result for a query, memoized. Sorting and paging happen after the cache. */
  async function fullSearch({ keywords, location, sources }) {
    const unique = [...new Set(sources)].filter((id) => byId.has(id)).sort();
    if (unique.length === 0) throw new Error('No valid sources selected');
    const key = `search:v${SEARCH_CACHE_VERSION}:${unique.join(',')}:${normalizeQuery(keywords)}:${normalizeQuery(location)}`;

    const hit = cache.get(key);
    if (hit) return { ...hit.value, cached: true, searchedAt: new Date(hit.createdAt).toISOString() };
    const result = await runSearch({ keywords, location, sources: unique });
    // Don't memoize a search where every board failed; try again next time.
    if (result.sources.some((s) => !s.error)) cache.set(key, result, SEARCH_TTL_MS);
    return { ...result, cached: false, searchedAt: new Date().toISOString() };
  }

  /**
   * One page of results. Paging, sorting and changing the age limit all reuse
   * the memoized search. Order: age filter → cap (by relevance) → sort → page.
   * @param {{ keywords: string, location: string, sources: string[], sort?: string, page?: number, maxAge?: string }} query
   */
  async function search({ keywords, location, sources, sort = 'relevance', page = 1, maxAge = DEFAULT_MAX_AGE }) {
    const result = await fullSearch({ keywords, location, sources });
    // Note: 'any' maps to null, so check membership rather than using ?? (which would treat null as missing).
    const maxDays = Object.hasOwn(MAX_AGE_OPTIONS, maxAge) ? MAX_AGE_OPTIONS[maxAge] : MAX_AGE_OPTIONS[DEFAULT_MAX_AGE];
    const t = now();

    const fresh = result.jobs
      .map((job) => withAge(job, t, maxDays))
      .filter((job) => maxDays === null || (job.ageDays !== null && job.ageDays <= maxDays));
    const capped = fresh.slice(0, maxResults);

    const sorter = SORTERS[sort];
    const ordered = sorter ? [...capped].sort(sorter) : capped;
    const total = ordered.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(Math.max(1, page), pages);

    // Per-board counts reflect what's actually shown after the age filter and cap.
    const shownBySource = new Map();
    for (const job of capped) shownBySource.set(job.source, (shownBySource.get(job.source) || 0) + 1);
    const sourceInfo = result.sources.map((s) => (s.error ? s : { ...s, count: shownBySource.get(s.id) || 0 }));

    return {
      jobs: ordered.slice((current - 1) * pageSize, current * pageSize),
      total,
      page: current,
      pages,
      pageSize,
      sort: sorter === undefined ? 'relevance' : sort,
      maxAge: maxDays === null ? 'any' : String(maxDays),
      // Across all pages, so the UI can say how many exist even if they're not on this page.
      nearMaxCount: capped.filter((job) => job.nearMaxAge).length,
      sources: sourceInfo,
      cached: result.cached,
      searchedAt: result.searchedAt,
    };
  }

  function listProviders() {
    return providers.map(({ id, name, homepage }) => ({ id, name, homepage }));
  }

  return { search, listProviders, sortKeys: SORT_KEYS };
}

const MAX_AGE_KEYS = Object.keys(MAX_AGE_OPTIONS);

module.exports = {
  createBoardSearch,
  matchesLocation,
  interleave,
  relevance,
  dedupe,
  isRemoteFriendly,
  withAge,
  SORT_KEYS,
  MAX_AGE_KEYS,
  DEFAULT_MAX_AGE,
};
