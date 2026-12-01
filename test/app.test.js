'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

const JOBS = [{ id: '42', title: 'Engineer', company: 'Acme', location: 'Remote', scrapedAt: '2026-01-01' }];

const fakeStore = {
  list: () => JOBS,
  getById: (id) => JOBS.find((j) => j.id === id) || null,
};

async function withServer(fn) {
  const server = createApp({ store: fakeStore }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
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
