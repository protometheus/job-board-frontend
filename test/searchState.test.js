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
