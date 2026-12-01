'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isUsLocation, isUsAlias } = require('../src/boards/usOnly');

test('isUsLocation accepts explicit US eligibility', () => {
  for (const loc of ['USA', 'USA Only', 'US Only', 'United States', 'Canada, United States', 'Canada,  USA',
    'North America', 'Americas, LATAM, Canada, USA timezones', 'U.S.']) {
    assert.equal(isUsLocation(loc), true, loc);
  }
});

test('isUsLocation rejects non-US and worldwide', () => {
  for (const loc of ['Worldwide', 'Anywhere in the World', 'Latin America', 'Latin America Only', 'South America',
    'UK Only', 'Europe', 'Australia', 'Russia', 'Belarus', '', null]) {
    assert.equal(isUsLocation(loc), false, String(loc));
  }
});

test('isNationwideUs', () => {
  const { isNationwideUs } = require('../src/boards/usOnly');
  for (const loc of ['USA Only', 'US Only', 'United States', 'Canada,  USA', 'Americas, LATAM, Canada, USA timezones']) {
    assert.equal(isNationwideUs(loc), true, loc);
  }
  for (const loc of ['Austin, TX, USA', 'New York, NY', 'Worldwide', 'UK Only']) {
    assert.equal(isNationwideUs(loc), false, loc);
  }
});

test('isUsAlias', () => {
  assert.equal(isUsAlias(' usa '), true);
  assert.equal(isUsAlias('United States'), true);
  assert.equal(isUsAlias('California'), false);
});
