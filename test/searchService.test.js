'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createJobStore } = require('../src/jobStore');
const { createSearchService } = require('../src/searchService');

function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-'));
  return createJobStore(path.join(dir, 'jobs.json'));
}

function makeJobs(n, prefix = '') {
  return Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}`, title: `Job ${i + 1}`, scrapedAt: '2026-11-30T00:00:00.000Z' }));
}

test('caps results at maxResults, saves them, and keeps scrape order', async () => {
  const store = tempStore();
  const svc = createSearchService({ scrape: async () => makeJobs(150), store, maxResults: 100 });
  const jobs = await svc.run({ keywords: 'x', location: '' });
  assert.equal(jobs.length, 100);
  assert.deepEqual(jobs.slice(0, 3).map((j) => j.id), ['1', '2', '3']);
  assert.equal(store.list().length, 100);
});

test('runs scrapes one at a time', async () => {
  let running = 0;
  let maxConcurrent = 0;
  const scrape = async ({ keywords }) => {
    running += 1;
    maxConcurrent = Math.max(maxConcurrent, running);
    await new Promise((r) => setTimeout(r, 20));
    running -= 1;
    return makeJobs(2, keywords);
  };
  const svc = createSearchService({ scrape, store: tempStore(), maxResults: 100 });
  await Promise.all([svc.run({ keywords: 'a', location: '' }), svc.run({ keywords: 'b', location: '' })]);
  assert.equal(maxConcurrent, 1);
});

test('shares an identical in-flight search instead of scraping twice', async () => {
  let calls = 0;
  const scrape = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 20));
    return makeJobs(1);
  };
  const svc = createSearchService({ scrape, store: tempStore(), maxResults: 100 });
  await Promise.all([svc.run({ keywords: 'Dev', location: 'NY' }), svc.run({ keywords: 'dev', location: 'ny' })]);
  assert.equal(calls, 1);
});

test('a failed search does not block the next one', async () => {
  let first = true;
  const scrape = async () => {
    if (first) {
      first = false;
      throw new Error('fail');
    }
    return makeJobs(1);
  };
  const svc = createSearchService({ scrape, store: tempStore(), maxResults: 100 });
  await assert.rejects(svc.run({ keywords: 'a', location: '' }));
  assert.equal((await svc.run({ keywords: 'b', location: '' })).length, 1);
});
