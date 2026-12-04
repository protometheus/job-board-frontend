'use strict';

/**
 * Repost detection and duplicate collapsing for job board results.
 *
 * A "job" is identified by its normalized title + company. Each distinct
 * posting time is clustered: postings more than REPOST_GAP_DAYS apart count as
 * separate posts, while closer ones are the same post cross-listed on several
 * boards (aggregators often copy a listing a day later). So:
 *
 *   repostCount = (number of clusters) − 1
 *
 * Posting times come from the current results plus the persistent posting
 * history, so reposts are noticed even after a board drops the old listing.
 */

const DAY_MS = 24 * 60 * 60_000;
const REPOST_GAP_DAYS = 2;

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Stable identity for "the same job"; null when there's no company to tell jobs apart. */
function repostKey(job) {
  const company = norm(job.company);
  return company ? `${norm(job.title)}|${company}` : null;
}

/** Count separate posts among posting times (ms) and return the latest one. */
function summarizePosts(times) {
  const sorted = [...new Set(times.filter(Number.isFinite))].sort((a, b) => a - b);
  if (sorted.length === 0) return { repostCount: 0, lastPostedMs: null };
  let clusters = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] - sorted[i - 1] > REPOST_GAP_DAYS * DAY_MS) clusters += 1;
  }
  return { repostCount: clusters - 1, lastPostedMs: sorted[sorted.length - 1] };
}

const postedMs = (job) => Date.parse(job.postedAt);

/**
 * Record every eligible posting in the history (so future searches can spot
 * reposts). No-op without a history store.
 */
function recordPostings(history, jobs) {
  if (!history) return;
  const postings = [];
  for (const job of jobs) {
    const key = repostKey(job);
    const ms = postedMs(job);
    if (key && Number.isFinite(ms)) postings.push({ key, url: job.url, postedAtMs: ms });
  }
  if (postings.length) history.record(postings);
}

/**
 * Collapse duplicates (same URL, or same title + company) into one result per
 * job, keeping relevance order. The newest posting represents the job, and it
 * gains repostCount / lastRepostedAt.
 */
function collapseReposts(jobs, history) {
  const groups = new Map();
  const keyOf = (job) => repostKey(job) || `url:${job.url}`;
  for (const job of jobs) {
    const k = keyOf(job);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(job);
  }

  const out = [];
  const emitted = new Set();
  const seenUrls = new Set();
  for (const job of jobs) {
    const k = keyOf(job);
    if (emitted.has(k)) continue;
    emitted.add(k);

    const members = groups.get(k);
    const newest = members.reduce((best, j) => ((postedMs(j) || 0) > (postedMs(best) || 0) ? j : best), members[0]);
    if (seenUrls.has(newest.url)) continue;
    members.forEach((j) => seenUrls.add(j.url));

    const key = repostKey(newest);
    const times = [...members.map(postedMs), ...(key && history ? history.postedTimes(key) : [])];
    const { repostCount, lastPostedMs } = summarizePosts(times);
    out.push({
      ...newest,
      repostCount,
      lastRepostedAt: repostCount > 0 ? new Date(lastPostedMs).toISOString() : null,
    });
  }
  return out;
}

module.exports = { repostKey, summarizePosts, recordPostings, collapseReposts, REPOST_GAP_DAYS };
