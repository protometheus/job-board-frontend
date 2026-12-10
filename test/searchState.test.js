'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load() {
  const sandbox = { URLSearchParams };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/searchState.js'), 'utf8'), sandbox);
  return sandbox.window.JobSearchState;
}

test('the URL keeps only what differs from the defaults', () => {
  const { toSearch, DEFAULTS } = load();
  const all = ['a', 'b', 'c'];
  assert.equal(toSearch({ ...DEFAULTS, sources: all }, all), '');
  assert.equal(toSearch({ ...DEFAULTS, q: 'go', sort: 'match', sources: ['a', 'c'] }, all), '?q=go&sort=match&sources=a%2Cc');
  assert.equal(toSearch({ ...DEFAULTS, q: '', view: 'saved', sources: all }, all), '?q=&view=saved');
});

test('reading the URL round-trips and falls back to defaults', () => {
  const { toSearch, fromSearch, DEFAULTS } = load();
  const state = { ...DEFAULTS, q: 'rust', location: 'Texas', maxAge: '7', sources: ['a'] };
  assert.deepEqual(plain(fromSearch(toSearch(state, ['a', 'b']))), state);
  assert.deepEqual(plain(fromSearch('')), { ...DEFAULTS, sources: null });
  assert.equal(fromSearch(`?q=${'x'.repeat(101)}`).q, DEFAULTS.q, 'too long falls back');
});

test('the target job from the Resume page replaces the default q, but the URL still wins', () => {
  const { fromSearch, DEFAULTS } = load();
  assert.equal(fromSearch('', { q: 'Data Engineer' }).q, 'Data Engineer');
  assert.equal(fromSearch('?q=rust', { q: 'Data Engineer' }).q, 'rust');
  assert.equal(fromSearch('?q=', { q: 'Data Engineer' }).q, '', 'an explicitly empty search stays empty');
  assert.equal(fromSearch('', { q: '' }).q, DEFAULTS.q, 'no target keeps the default');
});

test('the target job is kept for the session only, trimmed and capped', () => {
  const store = new Map();
  const sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const sandbox = { sessionStorage, document: {} };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/common.js'), 'utf8'), sandbox);
  const { targetJob } = sandbox.window.JobUI;
  assert.equal(targetJob.get(), '');
  targetJob.set('  Senior Backend Engineer ');
  assert.equal(targetJob.get(), 'Senior Backend Engineer');
  targetJob.set('x'.repeat(150));
  assert.equal(targetJob.get().length, 100);
  targetJob.set('');
  assert.equal(targetJob.get(), '', 'clearing the field clears the default');
  sandbox.window.sessionStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(targetJob.get(), '', 'unavailable storage falls back quietly');
  targetJob.set('Go Developer');
});
