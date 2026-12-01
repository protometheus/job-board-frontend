'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createJobStore, normalizeJob } = require('../src/jobStore');

function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-'));
  return createJobStore(path.join(dir, 'jobs.json'));
}

test('normalizeJob rejects records without a valid id or title', () => {
  assert.equal(normalizeJob({ id: '../etc', title: 'x' }), null);
  assert.equal(normalizeJob({ id: '123', title: '' }), null);
  assert.equal(normalizeJob(null), null);
});

test('normalizeJob drops non-LinkedIn and non-HTTPS urls', () => {
  assert.equal(normalizeJob({ id: '1', title: 't', url: 'javascript:alert(1)' }).url, '');
  assert.equal(normalizeJob({ id: '1', title: 't', url: 'http://www.linkedin.com/x' }).url, '');
  assert.equal(
    normalizeJob({ id: '1', title: 't', url: 'https://www.linkedin.com/jobs/view/1/' }).url,
    'https://www.linkedin.com/jobs/view/1/'
  );
});

test('upsertMany adds then updates by id', () => {
  const store = tempStore();
  assert.deepEqual(store.upsertMany([{ id: '1', title: 'A' }]), { added: 1, updated: 0, total: 1 });
  assert.deepEqual(store.upsertMany([{ id: '1', title: 'B' }, { id: '2', title: 'C' }]), {
    added: 1,
    updated: 1,
    total: 2,
  });
  assert.equal(store.getById('1').title, 'B');
});

test('list filters by keyword and location', () => {
  const store = tempStore();
  store.upsertMany([
    { id: '1', title: 'Backend Engineer', company: 'Acme', location: 'Remote' },
    { id: '2', title: 'Designer', company: 'Globex', location: 'Austin, TX' },
  ]);
  assert.deepEqual(store.list({ q: 'backend' }).map((j) => j.id), ['1']);
  assert.deepEqual(store.list({ q: 'globex' }).map((j) => j.id), ['2']);
  assert.deepEqual(store.list({ location: 'austin' }).map((j) => j.id), ['2']);
});

test('list respects limit', () => {
  const store = tempStore();
  store.upsertMany(Array.from({ length: 5 }, (_, i) => ({ id: String(i), title: `T${i}` })));
  assert.equal(store.list({ limit: 3 }).length, 3);
  assert.equal(store.list().length, 5);
});

test('missing data file yields an empty list', () => {
  assert.deepEqual(tempStore().list(), []);
});
