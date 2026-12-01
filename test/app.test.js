'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

const JOBS = [{ id: '42', title: 'Engineer', company: 'Acme', location: 'Remote', scrapedAt: '2026-01-01' }];

const fakeStore = {
  list: () => JOBS,
  getById: (id) => JOBS.find((j) => j.id === id) || null,
};

function fakeSearchService({ fail = false } = {}) {
  const calls = [];
  return {
    calls,
    run: async (q) => {
      calls.push(q);
      if (fail) throw new Error('boom');
      return JOBS;
    },
  };
}

const fakeBoardSearch = {
  calls: [],
  listProviders: () => [
    { id: 'remotive', name: 'Remotive', homepage: 'https://remotive.com' },
    { id: 'jobicy', name: 'Jobicy', homepage: 'https://jobicy.com' },
  ],
  async search(q) {
    this.calls.push(q);
    return { jobs: [], sources: [], cached: false, searchedAt: '2026-01-01T00:00:00.000Z' };
  },
};

const fakeCache = {
  clears: 0,
  clear() {
    this.clears += 1;
    return 7;
  },
};

async function withServer(fn, { searchService = fakeSearchService(), boardSearch = fakeBoardSearch, cache = fakeCache } = {}) {
  // Port is only known after listen, so build the app lazily with the real port.
  const http = require('http');
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  server.on('request', createApp({ store: fakeStore, searchService, boardSearch, cache, port, maxResults: 100 }));
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base, searchService);
  } finally {
    server.close();
  }
}

function postSearch(base, body, headers = {}) {
  return fetch(`${base}/api/searches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('GET /api/jobs returns jobs', () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/api/jobs`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { count: 1, jobs: JOBS });
  }));

test('GET /api/jobs/:id validates id and handles 404', () =>
  withServer(async (base) => {
    assert.equal((await fetch(`${base}/api/jobs/42`)).status, 200);
    assert.equal((await fetch(`${base}/api/jobs/nope`)).status, 404);
    assert.equal((await fetch(`${base}/api/jobs/bad%20id`)).status, 400);
  }));

test('responses include security headers', () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.ok(res.headers.get('content-security-policy').includes("default-src 'self'"));
    assert.equal(res.headers.get('x-powered-by'), null);
  }));

test('POST /api/searches runs a search and returns jobs', () =>
  withServer(async (base, svc) => {
    const res = await postSearch(base, { keywords: ' data engineer ', location: 'Austin, TX' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { count: 1, jobs: JOBS });
    assert.deepEqual(svc.calls, [{ keywords: 'data engineer', location: 'Austin, TX' }]);
  }));

test('POST /api/searches validates input', () =>
  withServer(async (base, svc) => {
    assert.equal((await postSearch(base, { keywords: '' })).status, 400);
    assert.equal((await postSearch(base, { keywords: 'x'.repeat(101) })).status, 400);
    assert.equal((await postSearch(base, { keywords: 'ok', location: 7 })).status, 400);
    assert.equal((await postSearch(base, '{not json')).status, 400);
    assert.equal((await postSearch(base, 'keywords=x', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal(svc.calls.length, 0);
  }));

test('POST /api/searches rejects cross-site and missing origins (CSRF)', () =>
  withServer(async (base, svc) => {
    assert.equal((await postSearch(base, { keywords: 'x' }, { Origin: 'https://evil.example' })).status, 403);
    const noOrigin = await fetch(`${base}/api/searches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: 'x' }),
    });
    assert.equal(noOrigin.status, 403);
    assert.equal(svc.calls.length, 0);
  }));

test('requests with a foreign Host header are rejected (DNS rebinding)', () =>
  withServer(async (base) => {
    const http = require('http');
    const { port } = new URL(base);
    const status = await new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/jobs', headers: { Host: `evil.example:${port}` } }, (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on('error', reject);
    });
    assert.equal(status, 403);
  }));

test('GET /api/boards lists boards', () =>
  withServer(async (base) => {
    const body = await (await fetch(`${base}/api/boards`)).json();
    assert.deepEqual(body.boards.map((b) => b.id), ['remotive', 'jobicy']);
  }));

test('GET /api/boards/search validates sources and passes the query through', () =>
  withServer(async (base) => {
    fakeBoardSearch.calls.length = 0;
    assert.equal((await fetch(`${base}/api/boards/search?q=x`)).status, 400);
    assert.equal((await fetch(`${base}/api/boards/search?q=x&sources=remotive,evil`)).status, 400);
    assert.equal((await fetch(`${base}/api/boards/search?q=x&q=y&sources=remotive`)).status, 400);
    assert.equal((await fetch(`${base}/api/boards/search?sources=remotive&sort=evil`)).status, 400);
    assert.equal((await fetch(`${base}/api/boards/search?sources=remotive&page=0`)).status, 400);
    assert.equal((await fetch(`${base}/api/boards/search?sources=remotive&page=-1`)).status, 400);
    assert.equal((await fetch(`${base}/api/boards/search?sources=remotive&maxAge=45`)).status, 400);
    const res = await fetch(`${base}/api/boards/search?q=%20go%20&location=USA&sources=remotive,jobicy&sort=newest&page=3&maxAge=7`);
    assert.equal(res.status, 200);
    await fetch(`${base}/api/boards/search?sources=remotive`);
    assert.deepEqual(fakeBoardSearch.calls, [
      { keywords: 'go', location: 'USA', sources: ['remotive', 'jobicy'], sort: 'newest', page: 3, maxAge: '7' },
      { keywords: '', location: '', sources: ['remotive'], sort: 'relevance', page: 1, maxAge: '30' },
    ]);
  }));

test('POST /api/cache/clear empties the cache (same-origin JSON only)', () =>
  withServer(async (base) => {
    fakeCache.clears = 0;
    const post = (headers) => fetch(`${base}/api/cache/clear`, { method: 'POST', headers, body: '{}' });

    assert.equal((await post({ 'Content-Type': 'application/json', Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ 'Content-Type': 'application/json' })).status, 403, 'missing Origin');
    assert.equal((await post({ 'Content-Type': 'text/plain', Origin: base })).status, 415);
    assert.equal((await fetch(`${base}/api/cache/clear`)).status, 404, 'GET does not clear');
    assert.equal(fakeCache.clears, 0);

    const ok = await post({ 'Content-Type': 'application/json', Origin: base });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { cleared: 7 });
    assert.equal(fakeCache.clears, 1);
  }));

test('tab pages are served without .html extensions', () =>
  withServer(async (base) => {
    for (const p of ['/', '/linkedin', '/about']) assert.equal((await fetch(`${base}${p}`)).status, 200, p);
  }));

test('POST /api/searches returns 502 with a generic message when scraping fails', () =>
  withServer(
    async (base) => {
      const res = await postSearch(base, { keywords: 'x' });
      assert.equal(res.status, 502);
      assert.doesNotMatch((await res.json()).error, /boom/);
    },
    { searchService: fakeSearchService({ fail: true }) }
  ));
