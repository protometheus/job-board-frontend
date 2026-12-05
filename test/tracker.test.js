'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function memoryStorage(initial = {}) {
  const items = { ...initial };
  return { items, getItem: (k) => (k in items ? items[k] : null), setItem: (k, v) => { items[k] = String(v); } };
}

function loadTracker() {
  const sandbox = { Date };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/tracker.js'), 'utf8'), sandbox);
  return sandbox.window.JobTracker;
}

const job = (id, extra = {}) => ({ id, source: 'remotive', sourceName: 'Remotive', title: `Job ${id}`, description: 'Go and AWS.', match: { score: 90 }, ...extra });

test('save, apply and hide are exclusive states, persisted without match scores', () => {
  const { create } = loadTracker();
  const storage = memoryStorage();
  const t = create(storage);
  t.set(job('1'), 'saved');
  t.set(job('2'), 'hidden');
  assert.equal(t.stateOf(job('1')), 'saved');
  t.set(job('1'), 'applied');
  assert.equal(t.stateOf(job('1')), 'applied', 'a new state replaces the old one');
  assert.deepEqual(plain(t.counts()), { saved: 0, applied: 1, hidden: 1 });
  const [stored] = plain(t.list('applied'));
  assert.equal(stored.title, 'Job 1');
  assert.equal(stored.match, undefined, 'stale scores are not kept');

  const again = create(storage); // a reload
  assert.equal(again.stateOf(job('2')), 'hidden');
  again.set(job('2'), null);
  assert.equal(again.stateOf(job('2')), null);
});

test('new means not seen on an earlier visit; a first visit marks nothing new', () => {
  const { create } = loadTracker();
  const storage = memoryStorage();
  const first = create(storage);
  assert.equal(first.isNew(job('1')), false);
  first.markSeen([job('1')]);
  const second = create(storage);
  assert.equal(second.isNew(job('1')), false);
  assert.equal(second.isNew(job('9')), true);
  second.markOpened(job('9'));
  assert.equal(create(storage).isOpened(job('9')), true);
});

test('broken or missing storage never throws', () => {
  const { create } = loadTracker();
  const t = create(memoryStorage({ 'jobTracker.v1': '{not json' }));
  t.set(job('1'), 'saved');
  assert.equal(t.stateOf(job('1')), 'saved');
  const none = create(null);
  none.set(job('1'), 'saved');
  assert.equal(none.list('saved').length, 1);
  const full = create({ getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } });
  assert.doesNotThrow(() => full.set(job('1'), 'saved'));
});
