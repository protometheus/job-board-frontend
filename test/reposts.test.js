'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCache, createPostingHistory } = require('../src/db');
const { createBoardSearch } = require('../src/boards/boardSearch');
const { repostKey, summarizePosts, collapseReposts } = require('../src/boards/reposts');

const NOW = Date.parse('2026-12-04T12:00:00.000Z');
const DAY = 24 * 60 * 60_000;
const daysAgo = (d) => new Date(NOW - d * DAY).toISOString();

function job(id, extra = {}) {
  return {
    id, source: 'a', sourceName: 'A', title: 'Senior Software Engineer', company: 'Acme', location: 'USA Only',
    workplaceType: 'Remote', url: `https://a.example/${id}`, postedAt: daysAgo(1), description: '',
    searchText: 'senior software engineer acme', ...extra,
  };
}

test('repostKey ignores case/punctuation and needs a company', () => {
  assert.equal(repostKey({ title: 'Sr. Engineer (Remote)', company: 'ACME, Inc.' }), 'sr engineer remote|acme inc');
  assert.equal(repostKey({ title: 'Product Manager', company: '' }), null);
});

test('summarizePosts: postings >2 days apart are separate posts; closer ones are cross-listings', () => {
  const t = (d) => NOW - d * DAY;
  assert.deepEqual(summarizePosts([t(1)]), { repostCount: 0, lastPostedMs: t(1) });
  assert.equal(summarizePosts([t(1), t(2)]).repostCount, 0, 'one day apart = same post on two boards');
  assert.equal(summarizePosts([t(1), t(10)]).repostCount, 1);
  assert.deepEqual(summarizePosts([t(30), t(15), t(1), t(1.5)]), { repostCount: 2, lastPostedMs: t(1) });
  assert.deepEqual(summarizePosts([]), { repostCount: 0, lastPostedMs: null });
});

test('collapseReposts keeps one result per job, represented by the newest posting', () => {
  const out = collapseReposts(
    [job('old', { postedAt: daysAgo(25) }), job('other', { title: 'Data Engineer' }), job('new', { postedAt: daysAgo(2) })],
    null
  );
  assert.deepEqual(out.map((j) => j.id), ['new', 'other'], 'newest wins, relevance position kept');
  assert.equal(out[0].repostCount, 1);
  assert.equal(out[0].lastRepostedAt, daysAgo(2));
  assert.equal(out[1].repostCount, 0);
  assert.equal(out[1].lastRepostedAt, null);
});

test('jobs without a company are never merged by title', () => {
  const out = collapseReposts([job('1', { company: '' }), job('2', { company: '' })], null);
  assert.equal(out.length, 2);
});

test('the same URL is only shown once', () => {
  const out = collapseReposts([job('1'), job('1b', { url: 'https://a.example/1', title: 'Other title' })], null);
  assert.equal(out.length, 1);
});

test('posting history persists postings and survives cache clears', () => {
  const history = createPostingHistory(':memory:', { now: () => NOW });
  history.record([
    { key: 'k', url: 'https://a.example/1', postedAtMs: NOW - 20 * DAY },
    { key: 'k', url: 'https://a.example/1', postedAtMs: NOW - 20 * DAY }, // duplicate ignored
    { key: 'k', url: 'https://a.example/2', postedAtMs: NOW - 2 * DAY },
  ]);
  assert.deepEqual(history.postedTimes('k').sort(), [NOW - 20 * DAY, NOW - 2 * DAY].sort());
  assert.deepEqual(history.postedTimes('missing'), []);
});

test('history purges rows older than the retention window', () => {
  const history = createPostingHistory(':memory:', { now: () => NOW, retentionDays: 30 });
  history.record([
    { key: 'k', url: 'https://a.example/old', postedAtMs: NOW - 40 * DAY },
    { key: 'k', url: 'https://a.example/new', postedAtMs: NOW - 5 * DAY },
  ]);
  assert.equal(history.purgeOld(), 1);
  assert.deepEqual(history.postedTimes('k'), [NOW - 5 * DAY]);
});

test('end to end: a repost is detected after the board drops the old listing', async () => {
  const history = createPostingHistory(':memory:', { now: () => NOW });
  let listings = [job('first', { postedAt: daysAgo(20) })];
  const provider = {
    id: 'a', name: 'A', homepage: 'https://a.example', ttlMs: 1, searchesServerSide: true,
    fetchJobs: async () => listings,
  };
  const svc = () => createBoardSearch({
    providers: [provider], cache: createCache(':memory:'), history, fetchJson: null, fetchText: null,
    maxResults: 250, pageSize: 25, now: () => NOW,
  });

  const before = await svc().search({ keywords: '', location: '', sources: ['a'], maxAge: 'any' });
  assert.equal(before.jobs[0].repostCount, 0);

  // Weeks later the board shows only the new posting of the same job.
  listings = [job('second', { postedAt: daysAgo(1) })];
  const after = await svc().search({ keywords: '', location: '', sources: ['a'], maxAge: 'any' });
  assert.equal(after.jobs.length, 1);
  assert.equal(after.jobs[0].id, 'second');
  assert.equal(after.jobs[0].repostCount, 1);
  assert.equal(after.jobs[0].lastRepostedAt, daysAgo(1));
});
