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

test('isUsLocation recognizes US states, state codes and major cities', () => {
  for (const loc of ['Maine', 'Austin, TX', 'New York', 'San Francisco', 'Remote - California', 'Seattle, WA']) {
    assert.equal(isUsLocation(loc), true, loc);
  }
  // State codes are case-sensitive so ordinary words never match.
  for (const loc of ['London, Greater London', 'Paris, France', 'Mexico', 'Join in, or not', 'Toronto, ON']) {
    assert.equal(isUsLocation(loc), false, loc);
  }
});

test('inferUsLocation finds explicit US statements only', () => {
  const { inferUsLocation } = require('../src/boards/usOnly');
  assert.equal(inferUsLocation('This role is Remote (US only). Apply now.'), 'Remote (US only)');
  assert.equal(inferUsLocation('Location: Austin, TX\nAbout us'), 'Austin, TX');
  assert.equal(inferUsLocation('We are a US-based team.'), 'US-based');
  assert.equal(inferUsLocation('Candidates must reside in the United States.'), 'United States');
  assert.equal(inferUsLocation('Join us from anywhere in the world!'), '');
  assert.equal(inferUsLocation('Location: Berlin, Germany'), '', 'a non-US location statement is not US');
  assert.equal(inferUsLocation(''), '');
});

test('isUsAlias', () => {
  assert.equal(isUsAlias(' usa '), true);
  assert.equal(isUsAlias('United States'), true);
  assert.equal(isUsAlias('California'), false);
});
