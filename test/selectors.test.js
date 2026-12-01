'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSearchUrl } = require('../scraper/selectors');

test('buildSearchUrl folds location into the query text', () => {
  const url = new URL(buildSearchUrl({ keywords: 'data engineer', location: 'Austin, TX', start: 25 }));
  assert.equal(url.origin + url.pathname, 'https://www.linkedin.com/jobs/search-results/');
  assert.equal(url.searchParams.get('keywords'), 'data engineer in Austin, TX');
  assert.equal(url.searchParams.get('start'), '25');
  assert.equal(url.searchParams.has('location'), false);
});

test('buildSearchUrl omits empty location and zero start', () => {
  const url = new URL(buildSearchUrl({ keywords: 'designer', location: '', start: 0 }));
  assert.equal(url.searchParams.get('keywords'), 'designer');
  assert.equal(url.searchParams.has('start'), false);
});
