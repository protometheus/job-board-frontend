'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCache } = require('../src/db');
const { createBoardSearch, interleave, matchesLocation, isRemoteFriendly } = require('../src/boards/boardSearch');

function job(source, i, extra = {}) {
  return {
    id: `${source}:${i}`, source, sourceName: source, title: `${source} engineer ${i}`, company: `Co ${i}`,
    location: 'USA Only', workplaceType: 'Remote', postedAt: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
    url: `https://${source}.example/${i}`, description: 'desc', searchText: `${source} job ${i} engineer`, ...extra,
  };
}

function provider(id, { jobs = [], fail = false, searchesServerSide = true } = {}) {
  const p = {
    id, name: id.toUpperCase(), homepage: `https://${id}.example`, ttlMs: 60_000, searchesServerSide, calls: 0,
    async fetchJobs() {
      p.calls += 1;
      if (fail) throw new Error('down');
      return jobs;
    },
  };
  return p;
}

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const DAY = 24 * 60 * 60_000;
const daysAgo = (d) => new Date(NOW - d * DAY).toISOString();

function setup(providers, { maxResults = 250, pageSize = 25 } = {}) {
  return createBoardSearch({
    providers, cache: createCache(':memory:'), fetchJson: null, fetchText: null, maxResults, pageSize, now: () => NOW,
  });
}

const many = (source, n) => Array.from({ length: n }, (_, i) => job(source, i));

test('interleaves sources round-robin', () => {
  assert.deepEqual(interleave([[1, 2, 3], ['a'], ['x', 'y']]), [1, 'a', 'x', 2, 'y', 3]);
});

test('caps at maxResults and paginates', async () => {
  const svc = setup([provider('a', { jobs: many('a', 200) }), provider('b', { jobs: many('b', 200) })]);
  const p1 = await svc.search({ keywords: 'engineer', location: '', sources: ['a', 'b'] });
  assert.equal(p1.total, 250);
  assert.equal(p1.pages, 10);
  assert.equal(p1.jobs.length, 25);
  assert.deepEqual(p1.jobs.slice(0, 2).map((j) => j.source), ['a', 'b']);
  assert.equal('searchText' in p1.jobs[0], false);
  assert.equal(p1.jobs[0].description, 'desc');

  const p10 = await svc.search({ keywords: 'engineer', location: '', sources: ['a', 'b'], page: 10 });
  assert.equal(p10.page, 10);
  assert.equal(p10.cached, true, 'paging reuses the memoized search');
  const beyond = await svc.search({ keywords: 'engineer', location: '', sources: ['a', 'b'], page: 99 });
  assert.equal(beyond.page, 10, 'page is clamped');
});

test('sorts the whole result before paging', async () => {
  const svc = setup([provider('a', { jobs: many('a', 60) })]);
  const res = await svc.search({ keywords: '', location: '', sources: ['a'], sort: 'newest' });
  const dates = res.jobs.map((j) => j.postedAt);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.equal(res.jobs[0].postedAt.slice(0, 10), '2026-11-28');
});

test('only US-eligible, remote-friendly jobs are returned', async () => {
  const a = provider('a', {
    jobs: [
      job('a', 1, { location: 'Worldwide' }),
      job('a', 2, { location: 'Latin America' }),
      job('a', 3, { location: 'UK Only' }),
      job('a', 4, { location: 'Canada, United States' }),
      job('a', 5, { location: 'USA', workplaceType: 'On-site' }),
      job('a', 6, { location: 'USA', title: 'Engineer (On-site, Austin)' }),
      job('a', 7, { location: 'USA', workplaceType: 'Hybrid' }),
      job('a', 8, { location: 'Americas, LATAM, Canada, USA timezones' }),
    ],
  });
  const res = await setup([a]).search({ keywords: '', location: '', sources: ['a'] });
  assert.deepEqual(res.jobs.map((j) => j.id).sort(), ['a:4', 'a:7', 'a:8']);
});

test('isRemoteFriendly', () => {
  assert.equal(isRemoteFriendly({ workplaceType: 'Remote', title: 'Dev' }), true);
  assert.equal(isRemoteFriendly({ workplaceType: 'Hybrid', title: 'Dev' }), true);
  assert.equal(isRemoteFriendly({ workplaceType: 'On-site', title: 'Dev' }), false);
  assert.equal(isRemoteFriendly({ workplaceType: 'Remote', title: 'Dev (In-office)' }), false);
  assert.equal(isRemoteFriendly({ workplaceType: 'Remote', title: 'Dev (Onsite or Remote)' }), true);
});

test('memoizes whole searches and provider responses', async () => {
  const a = provider('a', { jobs: [job('a', 1)] });
  const svc = setup([a]);
  const first = await svc.search({ keywords: 'Engineer', location: '', sources: ['a'] });
  const second = await svc.search({ keywords: '  engineer ', location: '', sources: ['a'] });
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(a.calls, 1);
  // A different location reuses the cached provider response.
  await svc.search({ keywords: 'engineer', location: 'california', sources: ['a'] });
  assert.equal(a.calls, 1);
});

test('one failing board does not fail the search', async () => {
  const ok = provider('ok', { jobs: [job('ok', 1)] });
  const bad = provider('bad', { fail: true });
  const res = await setup([ok, bad]).search({ keywords: '', location: '', sources: ['ok', 'bad'] });
  assert.equal(res.total, 1);
  assert.equal(res.sources.find((s) => s.id === 'bad').error, 'Unavailable right now');
});

test('ranks title matches first and drops irrelevant results', async () => {
  const a = provider('a', {
    jobs: [
      job('a', 1, { title: 'Office Assistant', searchText: 'office assistant' }),
      job('a', 2, { title: 'Platform Engineer', searchText: 'platform engineer software' }),
      job('a', 3, { title: 'Senior Software Engineer', searchText: 'senior software engineer' }),
    ],
  });
  const res = await setup([a]).search({ keywords: 'software engineer', location: '', sources: ['a'] });
  assert.deepEqual(res.jobs.map((j) => j.id), ['a:3', 'a:2']);
});

test('location narrows within the US; "USA" is a no-op', () => {
  const at = (location) => ({ location, workplaceType: 'Remote' });
  assert.equal(matchesLocation(at('United States'), 'USA'), true);
  assert.equal(matchesLocation(at('San Francisco, CA, USA'), 'san francisco'), true);
  assert.equal(matchesLocation(at('Austin, TX, USA'), 'California'), false);
  assert.equal(matchesLocation(at('USA Only'), 'California'), true, 'nationwide remote job is open to California');
  assert.equal(matchesLocation(at('Canada, United States'), 'Ohio'), true);
  assert.equal(matchesLocation(at('USA Only'), 'remote'), true);
});

test('de-duplicates the same job posted under different URLs', async () => {
  const a = provider('a', {
    jobs: [
      job('a', 1, { title: 'Senior Engineer', company: 'Deliveroo', url: 'https://a.example/1' }),
      job('a', 2, { title: 'Senior Engineer', company: 'Deliveroo', url: 'https://a.example/2' }),
    ],
  });
  const res = await setup([a]).search({ keywords: '', location: '', sources: ['a'] });
  assert.equal(res.total, 1);
});

test('defaults to jobs posted within 30 days; undated jobs are excluded unless "any"', async () => {
  const a = provider('a', {
    jobs: [
      job('a', 1, { postedAt: daysAgo(2) }),
      job('a', 2, { postedAt: daysAgo(29.5) }),
      job('a', 3, { postedAt: daysAgo(31) }),
      job('a', 4, { postedAt: '' }),
    ],
  });
  const svc = setup([a]);
  const def = await svc.search({ keywords: '', location: '', sources: ['a'] });
  assert.equal(def.maxAge, '30');
  assert.deepEqual(def.jobs.map((j) => j.id).sort(), ['a:1', 'a:2']);

  const week = await svc.search({ keywords: '', location: '', sources: ['a'], maxAge: '7' });
  assert.deepEqual(week.jobs.map((j) => j.id), ['a:1']);
  assert.equal(week.cached, true, 'changing the age limit reuses the cached search');

  const any = await svc.search({ keywords: '', location: '', sources: ['a'], maxAge: 'any' });
  assert.equal(any.total, 4);
  assert.equal(any.jobs.find((j) => j.id === 'a:4').ageDays, null);
});

test('flags postings in the oldest third of the window, and counts them across pages', async () => {
  const a = provider('a', {
    jobs: [
      job('a', 1, { postedAt: daysAgo(10) }),
      job('a', 2, { postedAt: daysAgo(25) }),
      job('a', 3, { postedAt: daysAgo(4.8) }), // ~5 days: near a 1-week limit (live data had several of these)
      job('a', 4, { postedAt: daysAgo(19) }), // just under 2/3 of 30
      job('a', 5, { postedAt: daysAgo(21) }), // just over 2/3 of 30
      job('a', 6, { postedAt: daysAgo(2) }),
    ],
  });
  const svc = setup([a]);
  const month = await svc.search({ keywords: '', location: '', sources: ['a'], maxAge: '30' });
  const flags = Object.fromEntries(month.jobs.map((j) => [j.id, j.nearMaxAge]));
  assert.deepEqual(flags, { 'a:1': false, 'a:2': true, 'a:3': false, 'a:4': false, 'a:5': true, 'a:6': false });
  assert.equal(month.nearMaxCount, 2);

  const week = await svc.search({ keywords: '', location: '', sources: ['a'], maxAge: '7' });
  assert.deepEqual(week.jobs.map((j) => [j.id, j.nearMaxAge]), [['a:3', true], ['a:6', false]]);
  assert.equal(week.nearMaxCount, 1);

  const threeDays = await svc.search({ keywords: '', location: '', sources: ['a'], maxAge: '3' });
  assert.deepEqual(threeDays.jobs.map((j) => [j.id, j.nearMaxAge]), [['a:6', true]]);

  const any = await svc.search({ keywords: '', location: '', sources: ['a'], maxAge: 'any' });
  assert.ok(any.jobs.every((j) => j.nearMaxAge === false), 'no limit, no warning');
  assert.equal(any.nearMaxCount, 0);
});

test('the 250 cap is applied after the age filter', async () => {
  const old = Array.from({ length: 300 }, (_, i) => job('old', i, { postedAt: daysAgo(60) }));
  const fresh = Array.from({ length: 300 }, (_, i) => job('new', i, { postedAt: daysAgo(3) }));
  const svc = setup([provider('old', { jobs: old }), provider('new', { jobs: fresh })]);
  const res = await svc.search({ keywords: '', location: '', sources: ['old', 'new'], maxAge: '30' });
  assert.equal(res.total, 250);
  assert.ok(res.jobs.every((j) => j.source === 'new'));
  assert.equal(res.sources.find((s) => s.id === 'old').count, 0, 'per-board counts reflect the filter');
});

test('rejects searches with no valid sources', async () => {
  await assert.rejects(setup([provider('a')]).search({ keywords: '', location: '', sources: ['zzz'] }));
});
